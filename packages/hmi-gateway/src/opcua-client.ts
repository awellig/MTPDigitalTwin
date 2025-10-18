import { 
  OPCUAClient as NodeOPCUAClient, 
  ClientSession,
  ClientSubscription,
  AttributeIds,
  DataValue,
  Variant,
  TimestampsToReturn,
  MonitoringParametersOptions,
  ReadValueIdOptions,
  WriteValueOptions,
  StatusCodes,
  CallMethodRequestOptions
} from 'node-opcua-client';

export class OPCUAClient {
  private client: NodeOPCUAClient;
  private session?: ClientSession;
  private subscription?: ClientSubscription;
  private subscriptions: Map<string, (nodeId: string, value: any) => void> = new Map();
  private connected: boolean = false;

  constructor(private endpointUrl: string) {
    this.client = NodeOPCUAClient.create({
      applicationName: 'HMI Gateway Client',
      connectionStrategy: {
        initialDelay: 1000,
        maxRetry: 1
      },
      securityMode: 'None',
      securityPolicy: 'None',
      endpointMustExist: false
    });
  }

  async connect(): Promise<void> {
    try {
      console.log(`Connecting to OPC UA server: ${this.endpointUrl}`);
      await this.client.connect(this.endpointUrl);
      
      this.session = await this.client.createSession();
      this.connected = true;
      
      console.log('Connected to OPC UA server');
    } catch (error) {
      console.error('Failed to connect to OPC UA server:', error);
      throw error;
    }
  }

  async disconnect(): Promise<void> {
    try {
      if (this.subscription) {
        await this.subscription.terminate();
        this.subscription = undefined;
      }
      
      if (this.session) {
        await this.session.close();
        this.session = undefined;
      }
      
      if (this.client) {
        await this.client.disconnect();
      }
      
      this.connected = false;
      console.log('Disconnected from OPC UA server');
    } catch (error) {
      console.error('Error during disconnect:', error);
    }
  }

  isConnected(): boolean {
    return this.connected && !!this.session;
  }

  async readValues(nodeIds: string[]): Promise<Record<string, any>> {
    if (!this.session) {
      throw new Error('Not connected to OPC UA server');
    }

    try {
      const nodesToRead: ReadValueIdOptions[] = nodeIds.map(nodeId => ({
        nodeId,
        attributeId: AttributeIds.Value
      }));

      const dataValues = await this.session.read(nodesToRead);
      const result: Record<string, any> = {};

      dataValues.forEach((dataValue: DataValue, index: number) => {
        const nodeId = nodeIds[index];
        if (dataValue.statusCode === StatusCodes.Good && dataValue.value) {
          result[nodeId] = dataValue.value.value;
        } else {
          result[nodeId] = null;
        }
      });

      return result;
    } catch (error) {
      console.error('Error reading values:', error);
      throw error;
    }
  }

  async writeValue(nodeId: string, value: any): Promise<boolean> {
    if (!this.session) {
      throw new Error('Not connected to OPC UA server');
    }

    try {
      const nodesToWrite: WriteValueOptions[] = [{
        nodeId,
        attributeId: AttributeIds.Value,
        value: {
          value: {
            dataType: this.inferDataType(value),
            value: value
          }
        }
      }];

      const statusCodes = await this.session.write(nodesToWrite);
      return statusCodes[0] === StatusCodes.Good;
    } catch (error) {
      console.error('Error writing value:', error);
      return false;
    }
  }

  async callMethod(methodNodeId: string, inputArguments: any[] = []): Promise<{ success: boolean; outputArguments?: any[]; error?: string }> {
    if (!this.session) {
      throw new Error('Not connected to OPC UA server');
    }

    try {
      // Extract object node ID from method node ID
      // Assuming format: ns=1;s=ObjectName.MethodName
      const parts = methodNodeId.split('.');
      if (parts.length !== 2) {
        throw new Error('Invalid method nodeId format');
      }
      
      const objectNodeId = parts[0];
      
      const methodsToCall: CallMethodRequestOptions[] = [{
        objectId: objectNodeId,
        methodId: methodNodeId,
        inputArguments: inputArguments.map(arg => new Variant({ 
          dataType: this.inferDataType(arg), 
          value: arg 
        }))
      }];

      const results = await this.session.call(methodsToCall);
      const result = results[0];

      if (result.statusCode === StatusCodes.Good) {
        return {
          success: true,
          outputArguments: result.outputArguments?.map(arg => arg.value) || []
        };
      } else {
        return {
          success: false,
          error: `Method call failed with status: ${result.statusCode.toString()}`
        };
      }
    } catch (error) {
      console.error('Error calling method:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  async subscribe(nodeIds: string[], callback: (nodeId: string, value: any) => void): Promise<void> {
    if (!this.session) {
      throw new Error('Not connected to OPC UA server');
    }

    try {
      // Create subscription if it doesn't exist
      if (!this.subscription) {
        this.subscription = await ClientSubscription.create(this.session, {
          requestedPublishingInterval: 500,
          requestedLifetimeCount: 10,
          requestedMaxKeepAliveCount: 2,
          maxNotificationsPerPublish: 2,
          publishingEnabled: true,
          priority: 10
        });

        this.subscription.on('keepalive', () => {
          // Keep subscription alive
        });

        this.subscription.on('terminated', () => {
          console.log('Subscription terminated');
          this.subscription = undefined;
        });
      }

      // Add monitored items for each nodeId
      for (const nodeId of nodeIds) {
        if (!this.subscriptions.has(nodeId)) {
          const monitoringParameters: MonitoringParametersOptions = {
            samplingInterval: 250,
            discardOldest: true,
            queueSize: 1
          };

          const monitoredItem = await this.subscription.monitor(
            { nodeId, attributeId: AttributeIds.Value },
            monitoringParameters,
            TimestampsToReturn.Both
          );

          monitoredItem.on('changed', (dataValue: DataValue) => {
            if (dataValue.statusCode === StatusCodes.Good && dataValue.value) {
              callback(nodeId, dataValue.value.value);
            }
          });

          this.subscriptions.set(nodeId, callback);
        }
      }
    } catch (error) {
      console.error('Error creating subscription:', error);
      throw error;
    }
  }

  async unsubscribe(nodeIds: string[]): Promise<void> {
    if (!this.subscription) {
      return;
    }

    try {
      // Remove specific nodeIds from subscription
      for (const nodeId of nodeIds) {
        this.subscriptions.delete(nodeId);
      }

      // If no more subscriptions, terminate the subscription
      if (this.subscriptions.size === 0 && this.subscription) {
        await this.subscription.terminate();
        this.subscription = undefined;
      }
    } catch (error) {
      console.error('Error unsubscribing:', error);
      throw error;
    }
  }

  private inferDataType(value: any): any {
    // Import DataType from node-opcua-client
    const { DataType } = require('node-opcua-client');
    
    if (typeof value === 'number') {
      return Number.isInteger(value) ? DataType.Int32 : DataType.Double;
    } else if (typeof value === 'boolean') {
      return DataType.Boolean;
    } else if (typeof value === 'string') {
      return DataType.String;
    } else {
      return DataType.Variant;
    }
  }
}