import { MTPopcUAServer } from './opcua-server';

async function main() {
  const server = new MTPopcUAServer(4840);
  
  // Handle graceful shutdown
  process.on('SIGINT', async () => {
    console.log('\nReceived SIGINT, shutting down gracefully...');
    await server.stop();
    process.exit(0);
  });

  process.on('SIGTERM', async () => {
    console.log('\nReceived SIGTERM, shutting down gracefully...');
    await server.stop();
    process.exit(0);
  });

  try {
    await server.initialize();
    await server.start();
  } catch (error) {
    console.error('Error starting OPC UA server:', error);
    process.exit(1);
  }
}

// Start the server
main().catch(console.error);