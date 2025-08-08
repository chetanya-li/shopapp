import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables
dotenv.config({ path: path.join(__dirname, '..', '.env') });

// Configuration object with defaults
const config = {
  // Application
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: parseInt(process.env.PORT) || 3000,
  
  // Server
  HOST: process.env.HOST || 'localhost',
  SERVER_URL: process.env.SERVER_URL || `http://localhost:${process.env.PORT || 3000}`,
  
  // API
  API_BASE_URL: process.env.API_BASE_URL || `http://localhost:${process.env.PORT || 3000}/api`,
  
  // Database
  DATABASE_PATH: process.env.DATABASE_PATH || './data/shop.db',
  DB_JOURNAL_MODE: process.env.DB_JOURNAL_MODE || 'WAL',
  DB_SYNCHRONOUS: process.env.DB_SYNCHRONOUS || 'NORMAL',
  
  // CORS
  ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS 
    ? process.env.ALLOWED_ORIGINS.split(',').map(origin => origin.trim())
    : ['http://localhost:3000', 'http://127.0.0.1:3000'],
  
  // Security
  JWT_SECRET: process.env.JWT_SECRET || 'dev-secret-change-in-production',
  
  // Logging
  LOG_LEVEL: process.env.LOG_LEVEL || 'dev',
  
  // File Upload
  MAX_FILE_SIZE: parseInt(process.env.MAX_FILE_SIZE) || 5 * 1024 * 1024, // 5MB
  
  // Rate Limiting
  RATE_LIMIT: {
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000, // 15 minutes
    max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS) || 100 // limit each IP to 100 requests per windowMs
  },

  // Helper functions
  isDevelopment: () => config.NODE_ENV === 'development',
  isProduction: () => config.NODE_ENV === 'production',
  isTest: () => config.NODE_ENV === 'test',

  // Database path resolver
  getDatabasePath: () => {
    if (path.isAbsolute(config.DATABASE_PATH)) {
      return config.DATABASE_PATH;
    }
    return path.join(__dirname, '..', config.DATABASE_PATH);
  }
};

// Validation
if (config.isProduction() && config.JWT_SECRET === 'dev-secret-change-in-production') {
  console.warn('WARNING: Using default JWT secret in production. Please set JWT_SECRET environment variable.');
}

if (config.isProduction() && config.SERVER_URL.includes('localhost')) {
  console.warn('WARNING: SERVER_URL contains localhost in production environment.');
}

console.log(`🚀 Configuration loaded for ${config.NODE_ENV} environment`);

export default config;
