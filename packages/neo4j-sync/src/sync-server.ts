import { readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { MTPManifestSchema } from '@biomanuf/shared';
import { Neo4jSync } from './neo4j-sync';
import { OPCUASubscriber } from './opcua-subscriber';

export class SyncServer {
  private neo4jSync: Neo4jSync;
  private opcuaSubscriber: OPCUASubscriber;

  constructor() {
    // Load configuration from environment
    const neo4jUri = process.env.NEO4J_URI || 'bolt://localhost:7687';
    const neo4jUser = process.env.NEO4J_USER || 'neo4j';
    const neo4jPassword = process.env.NEO4J_PASSWORD || 'password';
    const opcuaEndpoint = process.env.OPCUA_ENDPOINT || 'opc.tcp://localhost:4840';

    this.neo4jSync = new Neo4jSync(neo4jUri, neo4jUser, neo4jPassword);
    this.opcuaSubscriber = new OPCUASubscriber(opcuaEndpoint, this.neo4jSync);
  }

  async start(): Promise<void> {
    try {
      console.log('Starting Neo4j Sync Server...');

      // Connect to Neo4j
      await this.neo4jSync.connect();
      await this.neo4jSync.initializeSchema();

      // Load and sync MTP manifest
      await this.loadAndSyncManifest();

      // Start OPC UA subscription
      await this.opcuaSubscriber.start();

      console.log('Neo4j Sync Server started successfully');

      // Log status periodically
      setInterval(async () => {
        try {
          const status = await this.neo4jSync.getModuleStatus();
          console.log('Module Status:', status);
        } catch (error) {
          console.error('Error getting module status:', error);
        }
      }, 30000); // Every 30 seconds

    } catch (error) {
      console.error('Error starting sync server:', error);
      throw error;
    }
  }

  async stop(): Promise<void> {
    console.log('Stopping Neo4j Sync Server...');
    
    await this.opcuaSubscriber.stop();
    await this.neo4jSync.disconnect();
    
    console.log('Neo4j Sync Server stopped');
  }

  private async loadAndSyncManifest(): Promise<void> {
    const manifestPath = join(__dirname, '../../data/mtp_manifest.json');
    
    if (!existsSync(manifestPath)) {
      console.warn(`MTP manifest not found at ${manifestPath}`);
      return;
    }

    try {
      const manifestData = JSON.parse(readFileSync(manifestPath, 'utf-8'));
      const manifest = MTPManifestSchema.parse(manifestData);
      
      console.log(`Loading manifest: ${manifest.manifestId}`);
      await this.neo4jSync.syncManifest(manifest);
      
      console.log('Manifest synced to Neo4j');
    } catch (error) {
      console.error('Error loading manifest:', error);
      throw error;
    }
  }
}