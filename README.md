# Grocery Shop Billing System

A complete grocery shop billing system built with Node.js, Express.js, SQLite, and vanilla JavaScript. Features include inventory management, customer management, billing with multiple payment methods, analytics, and automatic API URL configuration for easy deployment.

## Features

- 📦 **Inventory Management**: Add, edit, delete items with stock tracking
- 🛒 **Smart Billing System**: Cart-based billing with real-time stock validation
- 👥 **Customer Management**: Customer database with credit/debt tracking
- 💳 **Multiple Payment Methods**: Cash, Online, and Credit (Udhar) support
- 📊 **Analytics Dashboard**: Sales reports, charts, and top products
- ⚙️ **Dynamic Configuration**: Environment-based API URL configuration
- 📱 **Responsive Design**: Works on desktop, tablet, and mobile
- 🎨 **Modern UI**: Clean, intuitive interface with tabs navigation

## Environment Configuration

This application supports dynamic API URL configuration for easy deployment across different environments.

### Environment Files

1. **`.env`** - Development environment (default)
2. **`.env.production`** - Production environment
3. **`.env.example`** - Template file with all available options

### Configuration Variables

```bash
# Application Configuration
NODE_ENV=development                    # Environment: development/production
PORT=3000                              # Server port

# Database Configuration
DATABASE_PATH=./data/shop.db           # Database file path

# Server Configuration
HOST=localhost                         # Server host (0.0.0.0 for production)
SERVER_URL=http://localhost:3000       # Full server URL
API_BASE_URL=http://localhost:3000/api # API base URL

# CORS Configuration
ALLOWED_ORIGINS=http://localhost:3000   # Comma-separated allowed origins

# Security
JWT_SECRET=your-secret-key             # JWT secret (change in production!)

# Logging
LOG_LEVEL=dev                          # Morgan log level (dev/combined)

# Database Settings
DB_JOURNAL_MODE=WAL                    # SQLite journal mode
DB_SYNCHRONOUS=NORMAL                  # SQLite synchronous mode

# File Upload
MAX_FILE_SIZE=5242880                  # 5MB file upload limit

# Rate Limiting
RATE_LIMIT_WINDOW_MS=900000           # 15 minutes
RATE_LIMIT_MAX_REQUESTS=100           # Max requests per window
```

## Installation & Setup

### Prerequisites
- Node.js (v16 or higher)
- npm or yarn

### Development Setup

1. **Clone or extract the project:**
   ```bash
   cd shop
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Copy environment template:**
   ```bash
   copy .env.example .env
   ```

4. **Start the development server:**
   ```bash
   npm start
   ```

5. **Open your browser:**
   Navigate to `http://localhost:3000`

### Production Setup

1. **Create production environment file:**
   ```bash
   copy .env.production .env
   ```

2. **Edit `.env` file for your production environment:**
   ```bash
   NODE_ENV=production
   PORT=80
   HOST=0.0.0.0
   SERVER_URL=https://yourdomain.com
   API_BASE_URL=https://yourdomain.com/api
   ALLOWED_ORIGINS=https://yourdomain.com,https://www.yourdomain.com
   JWT_SECRET=your-super-secure-production-secret
   DATABASE_PATH=/app/data/shop.db
   LOG_LEVEL=combined
   ```

3. **Install production dependencies:**
   ```bash
   npm install --production
   ```

4. **Start the production server:**
   ```bash
   npm start
   ```

## Deployment Options

### 1. Traditional VPS/Server

1. Copy files to your server
2. Install Node.js and npm
3. Configure `.env` file with your domain
4. Use PM2 for process management:
   ```bash
   npm install -g pm2
   pm2 start src/server.js --name "shop-billing"
   ```

### 2. Docker Deployment

Create a `Dockerfile`:

```dockerfile
FROM node:18-alpine
WORKDIR /app
COPY package*.json ./
RUN npm install --production
COPY . .
EXPOSE 3000
CMD ["npm", "start"]
```

Build and run:
```bash
docker build -t shop-billing .
docker run -d -p 3000:3000 --name shop-billing \
  -e NODE_ENV=production \
  -e SERVER_URL=https://yourdomain.com \
  -e API_BASE_URL=https://yourdomain.com/api \
  shop-billing
```

### 3. Cloud Platforms

#### Heroku
```bash
heroku create your-shop-name
heroku config:set NODE_ENV=production
heroku config:set SERVER_URL=https://your-shop-name.herokuapp.com
heroku config:set API_BASE_URL=https://your-shop-name.herokuapp.com/api
git push heroku main
```

#### Vercel/Netlify
Configure environment variables in your platform's dashboard.

## API Endpoints

### Items
- `GET /api/items` - Get all items
- `POST /api/items` - Create new item
- `PUT /api/items/:id` - Update item
- `DELETE /api/items/:id` - Delete item
- `POST /api/items/:id/adjust_stock` - Adjust stock

### Orders
- `GET /api/orders` - Get orders with filtering
- `POST /api/orders` - Create new order
- `GET /api/orders/:id` - Get single order
- `PUT /api/orders/:id` - Update order
- `DELETE /api/orders/:id` - Delete order

### Customers
- `GET /api/customers` - Get all customers
- `POST /api/customers` - Create new customer
- `PUT /api/customers/:id` - Update customer
- `DELETE /api/customers/:id` - Delete customer
- `POST /api/customers/:id/update_balance` - Update payment
- `POST /api/customers/sync-all` - Sync all balances

### Analytics
- `GET /api/analytics/sales-summary` - Sales summary
- `GET /api/analytics/sales-timeseries` - Time series data
- `GET /api/analytics/top-products` - Top selling products

### Settings
- `GET /api/settings` - Get shop settings
- `PUT /api/settings` - Update shop settings

### Configuration
- `GET /api/config` - Get client configuration
- `GET /api/health` - Health check

## Features in Detail

### Dynamic API URLs
The frontend automatically loads configuration from `/api/config` endpoint and adjusts all API calls based on the environment. This allows seamless deployment across different domains without code changes.

### Responsive Tables
All data tables are responsive and include mobile-optimized views with data labels.

### Stock Management
- Real-time stock validation
- Low stock alerts
- Stock adjustment functionality
- Prevents over-selling

### Payment System
- Multiple payment methods (Cash, Online, Credit)
- Payment validation and balance tracking
- Customer credit management
- Overpayment handling

### Customer Management
- Automatic customer creation from orders
- Balance tracking and payment history
- Customer search and filtering
- Bulk balance synchronization

## Database Schema

The application uses SQLite with the following main tables:
- `items` - Product inventory
- `orders` - Sales orders
- `order_items` - Order line items
- `customers` - Customer information
- `shop_settings` - Shop configuration

## Security Considerations

1. **Change default JWT secret** in production
2. **Use HTTPS** in production environments
3. **Configure CORS** properly for your domain
4. **Set up rate limiting** to prevent abuse
5. **Regular database backups**

## Troubleshooting

### Configuration Issues
- Ensure `.env` file exists and has correct syntax
- Check console logs for configuration loading messages
- Verify API URLs are accessible

### Database Issues
- Ensure `data` directory exists and is writable
- Check database file permissions
- Use absolute paths in production

### CORS Issues
- Verify `ALLOWED_ORIGINS` includes your domain
- Check browser console for CORS errors
- Ensure protocol (http/https) matches

## Support

If you encounter issues:
1. Check the console logs for error messages
2. Verify environment configuration
3. Ensure all dependencies are installed
4. Check file permissions for database directory

## License

This project is provided as-is for educational and commercial use.
