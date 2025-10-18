import { HMIGateway } from './gateway';

async function main() {
  const gateway = new HMIGateway(3001, 'opc.tcp://localhost:4840');

  // Handle graceful shutdown
  process.on('SIGINT', async () => {
    console.log('\nReceived SIGINT, shutting down HMI Gateway...');
    await gateway.stop();
    process.exit(0);
  });

  process.on('SIGTERM', async () => {
    console.log('\nReceived SIGTERM, shutting down HMI Gateway...');
    await gateway.stop();
    process.exit(0);
  });

  try {
    await gateway.start();
  } catch (error) {
    console.error('Error starting HMI Gateway:', error);
    process.exit(1);
  }
}

main().catch(console.error);