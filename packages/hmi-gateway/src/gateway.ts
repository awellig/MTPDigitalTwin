import express from 'express';
import { createServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import cors from 'cors';
import { OPCUAClient } from './opcua-client';
import { WSMessage, UAMethodCall, TimeUtils, MessageUtils } from '@biomanuf/shared';

export class HMIGateway {
  private app: express.Application;
  private server: any;
  private wss: WebSocketServer;
  private opcuaClient: OPCUAClient;
  private clients: Set<WebSocket> = new Set();

  constructor(private port: number = 3001, private opcuaEndpoint: string = 'opc.tcp://localhost:4840') {
    this.app = express();
    this.server = createServer(this.app);
    this.wss = new WebSocketServer({ server: this.server });
    this.opcuaClient = new OPCUAClient(opcuaEndpoint);

    this.setupExpress();
    this.setupWebSocket();
  }

  private setupExpress(): void {
    // Middleware
    this.app.use(cors({
      origin: ['http://localhost:5173', 'http://localhost:3000'],
      credentials: true
    }));
    this.app.use(express.json());

    // Health check
    this.app.get('/health', (req, res) => {
      res.json({
        status: 'ok',
        timestamp: TimeUtils.now(),
        opcua: this.opcuaClient.isConnected(),
        clients: this.clients.size
      });
    });

    // Get available OPC UA servers
    this.app.get('/find-servers', async (req, res) => {
      try {
        res.json([{
          applicationUri: 'urn:localhost:MTPServer',
          productUri: 'http://biomanuf.com/MTPServer',
          applicationName: 'MTP OPC UA Server',
          applicationType: 'Server',
          gatewayServerUri: null,
          discoveryProfileUri: null,
          discoveryUrls: [this.opcuaEndpoint]
        }]);
      } catch (error) {
        res.status(500).json({ error: 'Failed to discover servers' });
      }
    });

    // Write value to OPC UA server
    this.app.post('/write', async (req, res) => {
      try {
        const { nodeId, value } = req.body;
        
        if (!nodeId || value === undefined) {
          return res.status(400).json({ error: 'Missing nodeId or value' });
        }

        const success = await this.opcuaClient.writeValue(nodeId, value);
        
        if (success) {
          // Broadcast value change to WebSocket clients
          this.broadcastToClients(MessageUtils.createValueMessage(nodeId, value));
          res.json({ success: true });
        } else {
          res.status(500).json({ error: 'Failed to write value' });
        }
      } catch (error) {
        console.error('Write error:', error);
        res.status(500).json({ error: 'Internal server error' });
      }
    });

    // Call method on OPC UA server
    this.app.post('/call', async (req, res) => {
      try {
        const { methodNodeId, args = [] } = req.body as UAMethodCall;
        
        if (!methodNodeId) {
          return res.status(400).json({ error: 'Missing methodNodeId' });
        }

        const result = await this.opcuaClient.callMethod(methodNodeId, args);
        
        if (result.success) {
          res.json({ success: true, result: result.outputArguments });
        } else {
          res.status(500).json({ error: 'Method call failed', details: result.error });
        }
      } catch (error) {
        console.error('Method call error:', error);
        res.status(500).json({ error: 'Internal server error' });
      }
    });

    // Get current values for multiple node IDs
    this.app.post('/read', async (req, res) => {
      try {
        const { nodeIds } = req.body;
        
        if (!Array.isArray(nodeIds)) {
          return res.status(400).json({ error: 'nodeIds must be an array' });
        }

        const values = await this.opcuaClient.readValues(nodeIds);
        res.json({ values });
      } catch (error) {
        console.error('Read error:', error);
        res.status(500).json({ error: 'Internal server error' });
      }
    });
  }

  private setupWebSocket(): void {
    this.wss.on('connection', (ws: WebSocket) => {
      console.log('WebSocket client connected');
      this.clients.add(ws);

      // Send connection status
      ws.send(JSON.stringify({
        type: 'connection',
        status: 'connected',
        timestamp: TimeUtils.now()
      }));

      ws.on('message', async (data) => {
        try {
          const message = JSON.parse(data.toString());
          await this.handleWebSocketMessage(ws, message);
        } catch (error) {
          console.error('WebSocket message error:', error);
          ws.send(JSON.stringify(MessageUtils.createErrorMessage('Invalid message format')));
        }
      });

      ws.on('close', () => {
        console.log('WebSocket client disconnected');
        this.clients.delete(ws);
      });

      ws.on('error', (error) => {
        console.error('WebSocket error:', error);
        this.clients.delete(ws);
      });
    });
  }

  private async handleWebSocketMessage(ws: WebSocket, message: any): Promise<void> {
    switch (message.type) {
      case 'subscribe':
        await this.handleSubscription(ws, message.nodeIds);
        break;
      
      case 'unsubscribe':
        await this.handleUnsubscription(ws, message.nodeIds);
        break;

      case 'ping':
        ws.send(JSON.stringify({ type: 'pong', timestamp: TimeUtils.now() }));
        break;

      default:
        ws.send(JSON.stringify(MessageUtils.createErrorMessage(`Unknown message type: ${message.type}`)));
    }
  }

  private async handleSubscription(ws: WebSocket, nodeIds: string[]): Promise<void> {
    try {
      // Subscribe to value changes in OPC UA client
      await this.opcuaClient.subscribe(nodeIds, (nodeId: string, value: any) => {
        // Send value updates to this specific client
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify(MessageUtils.createValueMessage(nodeId, value)));
        }
      });

      ws.send(JSON.stringify({
        type: 'subscription',
        status: 'subscribed',
        nodeIds,
        timestamp: TimeUtils.now()
      }));
    } catch (error) {
      console.error('Subscription error:', error);
      ws.send(JSON.stringify(MessageUtils.createErrorMessage('Subscription failed')));
    }
  }

  private async handleUnsubscription(ws: WebSocket, nodeIds: string[]): Promise<void> {
    try {
      await this.opcuaClient.unsubscribe(nodeIds);
      
      ws.send(JSON.stringify({
        type: 'subscription',
        status: 'unsubscribed', 
        nodeIds,
        timestamp: TimeUtils.now()
      }));
    } catch (error) {
      console.error('Unsubscription error:', error);
      ws.send(JSON.stringify(MessageUtils.createErrorMessage('Unsubscription failed')));
    }
  }

  private broadcastToClients(message: object): void {
    const messageStr = JSON.stringify(message);
    
    this.clients.forEach(client => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(messageStr);
      }
    });
  }

  async start(): Promise<void> {
    // Connect to OPC UA server
    await this.opcuaClient.connect();
    
    // Start HTTP server
    return new Promise((resolve) => {
      this.server.listen(this.port, () => {
        console.log(`HMI Gateway running on port ${this.port}`);
        console.log(`WebSocket endpoint: ws://localhost:${this.port}`);
        console.log(`REST API: http://localhost:${this.port}`);
        resolve();
      });
    });
  }

  async stop(): Promise<void> {
    console.log('Stopping HMI Gateway...');
    
    // Close all WebSocket connections
    this.clients.forEach(client => {
      client.close();
    });
    
    // Disconnect OPC UA client
    await this.opcuaClient.disconnect();
    
    // Close HTTP server
    return new Promise((resolve) => {
      this.server.close(() => {
        console.log('HMI Gateway stopped');
        resolve();
      });
    });
  }
}