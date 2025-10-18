import { 
  D2ORecipe, 
  D2ORecipeSchema, 
  MTPManifest, 
  MTPManifestSchema,
  Module,
  Service,
  Parameter,
  Alarm,
  ProcessDisplay,
  HMIWidget,
  EquipmentClass,
  AlarmSeverity,
  NodeIdUtils,
  TimeUtils
} from '@biomanuf/shared';

export class MTPGenerator {
  
  generateManifest(recipe: D2ORecipe): MTPManifest {
    // Validate input
    const validatedRecipe = D2ORecipeSchema.parse(recipe);
    
    // Extract unique equipment from recipe steps
    const equipmentSet = new Set(validatedRecipe.steps.map(step => step.equipment));
    const equipmentList = Array.from(equipmentSet);
    
    // Generate modules for each equipment
    const modules: Module[] = equipmentList.map(equipmentName => 
      this.generateModuleForEquipment(equipmentName, validatedRecipe)
    );
    
    const manifest: MTPManifest = {
      manifestId: `MTP-D2O-${validatedRecipe.recipeId}`,
      version: '1.0.0',
      created: TimeUtils.now(),
      modules
    };
    
    // Validate output
    return MTPManifestSchema.parse(manifest);
  }
  
  private generateModuleForEquipment(equipmentName: string, recipe: D2ORecipe): Module {
    // Determine equipment class based on name patterns
    const equipmentClass = this.inferEquipmentClass(equipmentName);
    
    // Get steps for this equipment
    const equipmentSteps = recipe.steps.filter(step => step.equipment === equipmentName);
    
    // Generate services, parameters, alarms based on equipment type
    const services = this.generateServicesForEquipment(equipmentName, equipmentClass);
    const parameters = this.generateParametersForEquipment(equipmentName, equipmentClass);
    const alarms = this.generateAlarmsForEquipment(equipmentName, equipmentClass);
    const processDisplays = this.generateHMIForEquipment(equipmentName, equipmentClass, services, parameters, alarms);
    
    return {
      name: equipmentName,
      class: equipmentClass,
      description: `Generated from D2O recipe ${recipe.recipeId}`,
      services,
      parameters,
      alarms,
      processDisplays
    };
  }
  
  private inferEquipmentClass(equipmentName: string): string {
    const name = equipmentName.toUpperCase();
    
    if (name.includes('RM') || name.includes('REACTOR') || name.includes('BIOREACTOR')) {
      return EquipmentClass.ReactorModule;
    }
    if (name.includes('BP') || name.includes('BUFFER')) {
      return EquipmentClass.BufferPrep;
    }
    if (name.includes('CH') || name.includes('CHROM') || name.includes('COLUMN')) {
      return EquipmentClass.Chromatography;
    }
    if (name.includes('SF') || name.includes('FILTER') || name.includes('STERILE')) {
      return EquipmentClass.SterileFiltration;
    }
    
    return 'GenericModule';
  }
  
  private generateServicesForEquipment(equipmentName: string, equipmentClass: string): Service[] {
    const baseServices: Service[] = [
      {
        name: 'Start',
        methodNodeId: NodeIdUtils.createNodeId(1, `${equipmentName}.Start`)
      },
      {
        name: 'Stop', 
        methodNodeId: NodeIdUtils.createNodeId(1, `${equipmentName}.Stop`)
      }
    ];
    
    switch (equipmentClass) {
      case EquipmentClass.ReactorModule:
        return [
          ...baseServices,
          {
            name: 'Hold',
            methodNodeId: NodeIdUtils.createNodeId(1, `${equipmentName}.Hold`)
          },
          {
            name: 'SIP',
            methodNodeId: NodeIdUtils.createNodeId(1, `${equipmentName}.SIP`),
            description: 'Steam-In-Place sterilization cycle'
          }
        ];
        
      case EquipmentClass.BufferPrep:
        return [
          {
            name: 'Fill',
            methodNodeId: NodeIdUtils.createNodeId(1, `${equipmentName}.Fill`)
          },
          {
            name: 'Mix',
            methodNodeId: NodeIdUtils.createNodeId(1, `${equipmentName}.Mix`)
          },
          {
            name: 'Transfer',
            methodNodeId: NodeIdUtils.createNodeId(1, `${equipmentName}.Transfer`)
          }
        ];
        
      case EquipmentClass.Chromatography:
        return [
          {
            name: 'Prime',
            methodNodeId: NodeIdUtils.createNodeId(1, `${equipmentName}.Prime`)
          },
          {
            name: 'Load',
            methodNodeId: NodeIdUtils.createNodeId(1, `${equipmentName}.Load`)
          },
          {
            name: 'Elute',
            methodNodeId: NodeIdUtils.createNodeId(1, `${equipmentName}.Elute`)
          },
          {
            name: 'Regenerate',
            methodNodeId: NodeIdUtils.createNodeId(1, `${equipmentName}.Regenerate`)
          }
        ];
        
      case EquipmentClass.SterileFiltration:
        return [
          ...baseServices,
          {
            name: 'IntegrityTest',
            methodNodeId: NodeIdUtils.createNodeId(1, `${equipmentName}.IT`),
            description: 'Filter integrity test procedure'
          }
        ];
        
      default:
        return baseServices;
    }
  }
  
  private generateParametersForEquipment(equipmentName: string, equipmentClass: string): Parameter[] {
    switch (equipmentClass) {
      case EquipmentClass.ReactorModule:
        return [
          {
            name: 'TemperatureSP',
            dataType: 'Double',
            unit: 'C',
            nodeId: NodeIdUtils.createNodeId(1, `${equipmentName}.TemperatureSP`),
            default: 36.5,
            min: 30,
            max: 40
          },
          {
            name: 'TemperaturePV',
            dataType: 'Double',
            unit: 'C', 
            nodeId: NodeIdUtils.createNodeId(1, `${equipmentName}.TemperaturePV`),
            readOnly: true
          },
          {
            name: 'AgitatorRPM',
            dataType: 'Int32',
            unit: 'rpm',
            nodeId: NodeIdUtils.createNodeId(1, `${equipmentName}.AgitatorRPM`),
            default: 800,
            min: 300,
            max: 1200
          },
          {
            name: 'DO',
            dataType: 'Double',
            unit: '%',
            nodeId: NodeIdUtils.createNodeId(1, `${equipmentName}.DO`),
            readOnly: true,
            min: 0,
            max: 100
          },
          {
            name: 'pH',
            dataType: 'Double',
            nodeId: NodeIdUtils.createNodeId(1, `${equipmentName}.pH`),
            readOnly: true,
            precision: 2
          },
          {
            name: 'FoamLevel',
            dataType: 'Double',
            unit: '%',
            nodeId: NodeIdUtils.createNodeId(1, `${equipmentName}.Foam`),
            readOnly: true,
            min: 0,
            max: 100
          }
        ];
        
      case EquipmentClass.BufferPrep:
        return [
          {
            name: 'Level',
            dataType: 'Double',
            unit: 'L',
            nodeId: NodeIdUtils.createNodeId(1, `${equipmentName}.Level`),
            readOnly: true,
            min: 0,
            max: 1000
          },
          {
            name: 'pH',
            dataType: 'Double',
            nodeId: NodeIdUtils.createNodeId(1, `${equipmentName}.pH`),
            readOnly: true,
            precision: 2
          },
          {
            name: 'Conductivity',
            dataType: 'Double',
            unit: 'mS/cm',
            nodeId: NodeIdUtils.createNodeId(1, `${equipmentName}.Cond`),
            readOnly: true,
            precision: 2
          },
          {
            name: 'TemperaturePV',
            dataType: 'Double',
            unit: 'C',
            nodeId: NodeIdUtils.createNodeId(1, `${equipmentName}.TemperaturePV`),
            readOnly: true
          }
        ];
        
      case EquipmentClass.Chromatography:
        return [
          {
            name: 'FlowRate',
            dataType: 'Double',
            unit: 'mL/min',
            nodeId: NodeIdUtils.createNodeId(1, `${equipmentName}.Flow`),
            min: 5,
            max: 50,
            default: 20
          },
          {
            name: 'UV280',
            dataType: 'Double',
            unit: 'AU',
            nodeId: NodeIdUtils.createNodeId(1, `${equipmentName}.UV`),
            readOnly: true,
            precision: 3
          },
          {
            name: 'Pressure',
            dataType: 'Double',
            unit: 'bar',
            nodeId: NodeIdUtils.createNodeId(1, `${equipmentName}.Pressure`),
            readOnly: true,
            min: 0.2,
            max: 3.5,
            precision: 2
          },
          {
            name: 'ColumnVolume',
            dataType: 'Double',
            unit: 'CV',
            nodeId: NodeIdUtils.createNodeId(1, `${equipmentName}.CV`),
            readOnly: true,
            precision: 1
          }
        ];
        
      case EquipmentClass.SterileFiltration:
        return [
          {
            name: 'InletPressure',
            dataType: 'Double',
            unit: 'bar',
            nodeId: NodeIdUtils.createNodeId(1, `${equipmentName}.PIn`),
            readOnly: true,
            min: 0.2,
            max: 2.0,
            precision: 2
          },
          {
            name: 'DeltaP',
            dataType: 'Double',
            unit: 'bar',
            nodeId: NodeIdUtils.createNodeId(1, `${equipmentName}.DeltaP`),
            readOnly: true,
            min: 0.05,
            max: 1.2,
            precision: 3
          },
          {
            name: 'FlowRate',
            dataType: 'Double',
            unit: 'L/h',
            nodeId: NodeIdUtils.createNodeId(1, `${equipmentName}.Flow`),
            min: 5,
            max: 50,
            default: 25
          }
        ];
        
      default:
        return [];
    }
  }
  
  private generateAlarmsForEquipment(equipmentName: string, equipmentClass: string): Alarm[] {
    switch (equipmentClass) {
      case EquipmentClass.ReactorModule:
        return [
          {
            name: 'TempHigh',
            nodeId: NodeIdUtils.createNodeId(1, `${equipmentName}.TempHigh`),
            severity: AlarmSeverity.High,
            description: 'Temperature above 38°C'
          },
          {
            name: 'pHLow',
            nodeId: NodeIdUtils.createNodeId(1, `${equipmentName}.pHLow`),
            severity: AlarmSeverity.Medium,
            description: 'pH below 6.8'
          },
          {
            name: 'DOLow',
            nodeId: NodeIdUtils.createNodeId(1, `${equipmentName}.DOLow`),
            severity: AlarmSeverity.Medium,
            description: 'Dissolved oxygen below 30%'
          }
        ];
        
      case EquipmentClass.BufferPrep:
        return [
          {
            name: 'Overfill',
            nodeId: NodeIdUtils.createNodeId(1, `${equipmentName}.Overfill`),
            severity: AlarmSeverity.Medium,
            description: 'Tank level above 950L'
          },
          {
            name: 'MixFault',
            nodeId: NodeIdUtils.createNodeId(1, `${equipmentName}.MixFault`),
            severity: AlarmSeverity.Low,
            description: 'Mixer motor fault'
          }
        ];
        
      case EquipmentClass.Chromatography:
        return [
          {
            name: 'OverPressure',
            nodeId: NodeIdUtils.createNodeId(1, `${equipmentName}.OverPressure`),
            severity: AlarmSeverity.High,
            description: 'System pressure above 3.5 bar'
          },
          {
            name: 'UVHigh',
            nodeId: NodeIdUtils.createNodeId(1, `${equipmentName}.UVHigh`),
            severity: AlarmSeverity.Low,
            description: 'UV280 peak detection'
          }
        ];
        
      case EquipmentClass.SterileFiltration:
        return [
          {
            name: 'IntegrityFail',
            nodeId: NodeIdUtils.createNodeId(1, `${equipmentName}.ITFail`),
            severity: AlarmSeverity.High,
            description: 'Filter integrity test failure'
          },
          {
            name: 'DeltaPHigh',
            nodeId: NodeIdUtils.createNodeId(1, `${equipmentName}.DeltaPHigh`),
            severity: AlarmSeverity.Medium,
            description: 'Differential pressure above 1.0 bar'
          }
        ];
        
      default:
        return [];
    }
  }
  
  private generateHMIForEquipment(
    equipmentName: string, 
    equipmentClass: string,
    services: Service[],
    parameters: Parameter[],
    alarms: Alarm[]
  ): ProcessDisplay[] {
    
    const widgets: HMIWidget[] = [];
    
    // Add parameter widgets
    parameters.forEach(param => {
      if (param.readOnly) {
        // Read-only parameters become gauges or numeric displays
        if (param.unit === '%' || param.unit === 'bar' || param.unit === 'C') {
          widgets.push({
            kind: 'Gauge',
            label: `${param.name} (${param.unit || ''})`,
            bind: param.nodeId,
            min: param.min,
            max: param.max
          });
        } else {
          widgets.push({
            kind: 'Numeric',
            label: `${param.name} (${param.unit || ''})`,
            bind: param.nodeId,
            precision: param.precision
          });
        }
      } else {
        // Writable parameters become sliders or numeric inputs
        if (param.dataType === 'Int32' || (param.min !== undefined && param.max !== undefined)) {
          widgets.push({
            kind: 'Slider',
            label: `${param.name} (${param.unit || ''})`,
            bind: param.nodeId,
            min: param.min,
            max: param.max,
            step: param.dataType === 'Int32' ? 1 : 0.1
          });
        } else {
          widgets.push({
            kind: 'Numeric',
            label: `${param.name} (${param.unit || ''})`,
            bind: param.nodeId,
            precision: param.precision
          });
        }
      }
    });
    
    // Add service buttons
    services.forEach(service => {
      widgets.push({
        kind: 'Button',
        label: service.name,
        invoke: service.methodNodeId
      });
    });
    
    // Add alarm indicators
    alarms.forEach(alarm => {
      widgets.push({
        kind: 'Alarm',
        label: alarm.name,
        bind: alarm.nodeId
      });
    });
    
    // Add trend widget for key parameters
    const trendSeries = parameters
      .filter(p => p.readOnly && ['TemperaturePV', 'DO', 'UV280', 'Pressure', 'DeltaP'].includes(p.name))
      .map(p => p.nodeId)
      .slice(0, 3); // Limit to 3 series
      
    if (trendSeries.length > 0) {
      widgets.push({
        kind: 'Trend',
        label: 'Process Trend',
        series: trendSeries,
        windowSec: equipmentClass === EquipmentClass.Chromatography ? 600 : 300
      });
    }
    
    return [{
      page: `${equipmentName} Overview`,
      widgets
    }];
  }
}