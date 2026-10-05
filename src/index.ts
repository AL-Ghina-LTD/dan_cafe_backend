import 'dotenv/config';
import './types/express';
import app from './server';
import { platformPrisma } from './config/platformDb';
import { registerGracefulShutdown } from './shutdown';

const PORT = Number(process.env.PORT) || 3000;

platformPrisma
  .$connect()
  .then(() => {
    console.log('Connected to platform database');
  })
  .catch((error) => {
    console.error('Error connecting to database:', error);
  });

const server = app.listen(PORT, '0.0.0.0');

registerGracefulShutdown(server);

server.on('listening', () => {
  console.log(`Dan Cafe API listening on port ${PORT}`);
});

server.on('error', (err: NodeJS.ErrnoException) => {
  if (err.code === 'EADDRINUSE') {
    console.error(
      `Port ${PORT} is already in use. For local dev use PORT=3001 in .env, or run: docker compose stop api`,
    );
    process.exit(1);
  }
  throw err;
});
