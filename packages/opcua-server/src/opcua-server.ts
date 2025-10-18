import {
  OPCUAServer,
  Variant,
  DataType,
  StatusCodes,
  UAMethod,
  UAVariable,
  UAObject,
  nodesets,
  AddressSpace,
  SessionContext,
  CallMethodResultOptions,
  InstantiateObjectOptions
} from 'node-opcua';
import { readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { MTPManifest, MTPManifestSchema, SimulationUtils } from '@biomanuf/shared';
import { EquipmentSimulator } from './simulation';

export class MTPopcUAServer {
  private server: OPCUAServer;
  private simulator: EquipmentSimulator;
  private manifest?: MTPManifest;

  constructor(port: number = 4840) {
    this.server = new OPCUAServer({
      port,
      resourcePath: '/UA/MTPopcUA',
      buildInfo: {
        productName: 'MTP OPC UA Simulation Server',
        buildNumber: '1.0.0',
        buildDate: new Date()
      },
      nodeset_filename: [
        nodesets.standard
      ],
      maxAllowedSessionNumber: 10,
      maxConnectionsPerEndpoint: 10,
      serverCapabilities: {
        maxBrowseContinuationPoints: 10,
        maxHistoryContinuationPoints: 10
      }
    });
    
    this.simulator = new EquipmentSimulator();
  }

  async initialize(): Promise<void> {
    // Load MTP manifest
    await this.loadManifest();
    
    await this.server.initialize();
    
    // Build address space from manifest
    this.buildAddressSpace();
    
    // Start simulation
    this.simulator.start();
    
    console.log('OPC UA Server initialized');
  }

  async start(): Promise<void> {
    await this.server.start();
    console.log(`OPC UA Server started on ${this.server.getEndpointUrl()}`);
    console.log(`Server is now listening ... (press CTRL+C to stop)`);
  }

  async stop(): Promise<void> {
    this.simulator.stop();
    await this.server.shutdown();
    console.log('OPC UA Server stopped');
  }

  private async loadManifest(): Promise<void> {
    const manifestPath = join(__dirname, '../../data/mtp_manifest.json');
    
    if (!existsSync(manifestPath)) {
      console.warn(`MTP manifest not found at ${manifestPath}, using default equipment`);
      this.createDefaultManifest();
      return;
    }

    try {
      const manifestData = JSON.parse(readFileSync(manifestPath, 'utf-8'));
      this.manifest = MTPManifestSchema.parse(manifestData);
      console.log(`Loaded MTP manifest: ${this.manifest.manifestId}`);
      console.log(`Equipment modules: ${this.manifest.modules.map(m => m.name).join(', ')}`);
    } catch (error) {
      console.error('Error loading MTP manifest:', error);
      this.createDefaultManifest();
    }
  }

  private createDefaultManifest(): void {
    // Fallback default manifest if file doesn't exist
    this.manifest = {
      manifestId: 'DEFAULT-MTP-001',
      version: '1.0.0',
      modules: [
        {
          name: 'RM-01',
          class: 'ReactorModule',
          services: [],
          parameters: [
            {
              name: 'TemperaturePV',
              dataType: 'Double',
              unit: 'C',
              nodeId: 'ns=1;s=RM-01.TemperaturePV',
              readOnly: true
            }
          ],
          alarms: [],
          processDisplays: []
        }
      ]
    };
  }

  private buildAddressSpace(): void {
    if (!this.manifest) {
      console.error('No manifest available to build address space');
      return;
    }

    const addressSpace = this.server.engine.addressSpace!;

    // Create namespace
    const namespace = addressSpace.getOwnNamespace();

    // Create root equipment folder
    const equipmentFolder = namespace.addFolder('ObjectsFolder', {
      browseName: 'Equipment',
      displayName: 'MTP Equipment'
    });

    // Create modules
    this.manifest.modules.forEach(module => {
      this.createModuleObject(namespace, equipmentFolder, module);
    });
  }

  private createModuleObject(namespace: any, parentFolder: UAObject, module: any): void {
    // Create module object
    const moduleObject = namespace.addObject({
      componentOf: parentFolder,
      browseName: module.name,
      displayName: `${module.name} (${module.class})`,
      typeDefinition: 'BaseObjectType'
    });

    // Add parameters as variables
    module.parameters.forEach((param: any) => {
      this.createParameterVariable(namespace, moduleObject, param);
    });

    // Add alarms as boolean variables
    module.alarms.forEach((alarm: any) => {
      this.createAlarmVariable(namespace, moduleObject, alarm);
    });

    // Add services as methods
    module.services.forEach((service: any) => {
      this.createServiceMethod(namespace, moduleObject, service);
    });

    // Register module with simulator
    this.simulator.addModule(module);
  }

  private createParameterVariable(namespace: any, moduleObject: UAObject, param: any): void {
    const dataType = this.mapDataType(param.dataType);
    
    const variable = namespace.addVariable({
      componentOf: moduleObject,
      browseName: param.name,
      displayName: param.name,
      dataType,
      nodeId: param.nodeId,
      value: {
        get: () => {
          const simValue = this.simulator.getParameterValue(param.nodeId);
          return new Variant({ 
            dataType, 
            value: simValue !== undefined ? simValue : (param.default || 0) 
          });
        },
        set: param.readOnly ? undefined : (variant: Variant) => {
          this.simulator.setParameterValue(param.nodeId, variant.value);
          return StatusCodes.Good;
        }
      }
    });

    // Add engineering units if specified
    if (param.unit) {
      namespace.addVariable({
        componentOf: variable,
        browseName: 'EngineeringUnits',
        displayName: 'Engineering Units',
        dataType: 'EUInformation',
        value: {
          get: () => new Variant({
            dataType: DataType.ExtensionObject,
            value: {
              namespaceUri: 'http://www.opcfoundation.org/UA/units/un/cefact',
              unitId: 0,
              displayName: { text: param.unit },
              description: { text: param.unit }
            }
          })
        }
      });
    }

    // Add range if specified
    if (param.min !== undefined && param.max !== undefined) {
      namespace.addVariable({
        componentOf: variable,
        browseName: 'EURange',
        displayName: 'EU Range',
        dataType: 'Range',
        value: {
          get: () => new Variant({
            dataType: DataType.ExtensionObject,
            value: {
              low: param.min,
              high: param.max
            }
          })
        }
      });
    }
  }

  private createAlarmVariable(namespace: any, moduleObject: UAObject, alarm: any): void {
    namespace.addVariable({
      componentOf: moduleObject,
      browseName: alarm.name,
      displayName: alarm.name,
      dataType: 'Boolean',
      nodeId: alarm.nodeId,
      value: {
        get: () => {
          const alarmActive = this.simulator.getAlarmState(alarm.nodeId);
          return new Variant({ dataType: DataType.Boolean, value: alarmActive });
        }
      }
    });
  }

  private createServiceMethod(namespace: any, moduleObject: UAObject, service: any): void {
    namespace.addMethod(moduleObject, {
      browseName: service.name,
      displayName: service.name,
      nodeId: service.methodNodeId,
      
      inputArguments: [],
      outputArguments: [
        {
          name: 'Success',
          dataType: DataType.Boolean,
          description: 'Service execution result'
        }
      ],

      func: (inputArguments: Variant[], context: SessionContext): CallMethodResultOptions => {
        try {
          console.log(`Executing service: ${service.name} on ${moduleObject.browseName.toString()}`);
          
          // Execute service in simulator
          const success = this.simulator.executeService(service.methodNodeId, service.name);
          
          return {
            statusCode: StatusCodes.Good,
            outputArguments: [
              new Variant({ dataType: DataType.Boolean, value: success })
            ]
          };
        } catch (error) {
          console.error(`Error executing service ${service.name}:`, error);
          return {
            statusCode: StatusCodes.BadInternalError,
            outputArguments: [
              new Variant({ dataType: DataType.Boolean, value: false })
            ]
          };
        }
      }
    });
  }

  private mapDataType(mtpDataType: string): DataType {
    switch (mtpDataType) {
      case 'Double': return DataType.Double;
      case 'Int32': return DataType.Int32;
      case 'Boolean': return DataType.Boolean;
      case 'String': return DataType.String;
      default: return DataType.Variant;
    }
  }
}