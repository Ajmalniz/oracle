# 🔄 Oracle Replication Dashboard

[![Node.js](https://img.shields.io/badge/Node.js-14+-green.svg)](https://nodejs.org/)
[![Oracle](https://img.shields.io/badge/Oracle-Database-red.svg)](https://www.oracle.com/database/)
[![Express](https://img.shields.io/badge/Express.js-4.x-blue.svg)](https://expressjs.com/)
[![License](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

A comprehensive solution for replicating data from an Oracle database to power a live monitoring dashboard with custom authentication. This project provides real-time data synchronization, secure user management, and a modern web interface for monitoring replicated data.

## ✨ Features

- 🔄 **Real-time Data Replication** - Synchronizes data from Oracle middleware schema to target schema
- 🔐 **Custom Authentication** - JWT-based user authentication with role-based access control
- 📊 **Live Monitoring Dashboard** - Modern, responsive web interface for data visualization
- ⚡ **WebSocket Support** - Real-time updates and notifications
- 👥 **User Management** - Complete user registration, login, and management system
- 📤 **Data Export** - Export replicated data in JSON and CSV formats
- 🏥 **Health Monitoring** - System health checks and status monitoring
- 🔒 **Security** - Rate limiting, input validation, and secure password hashing

## 🏗️ Architecture

```mermaid
graph TB
    A[Oracle Database<br/>Middleware Schema] -->|Real-time Sync| B[Replication Service]
    B --> C[Target Schema<br/>Replicated Data]
    B --> D[WebSocket Server]
    C --> E[Dashboard API]
    E --> F[Web Dashboard<br/>Frontend]
    D --> F
    G[User Authentication<br/>JWT Tokens] --> E
    H[User Management<br/>Database] --> G
```

## 🚀 Quick Start

### Prerequisites

- **Node.js** (v14 or higher)
- **Oracle Database** (11g or higher)
- **Oracle Instant Client**
- **npm** or **yarn**

### Installation

1. **Clone the repository**
   ```bash
   git clone https://github.com/yourusername/oracle-dashboard-replication.git
   cd oracle-dashboard-replication
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Configure environment**
   ```bash
   cp env.example .env
   # Edit .env with your Oracle database credentials
   ```

4. **Start the application**
   ```bash
   npm start
   ```

5. **Access the dashboard**
   ```
   http://localhost:3000
   ```

## 📋 Detailed Setup

### Oracle Database Setup

1. **Install Oracle Instant Client**
   - Download from [Oracle website](https://www.oracle.com/database/technologies/instant-client/downloads.html)
   - Extract to a directory (e.g., `C:\oracle\instantclient_21_8`)
   - Add the directory to your system PATH

2. **Configure Database Users**
   ```sql
   -- Create replication user
   CREATE USER replication_user IDENTIFIED BY your_password;
   GRANT CONNECT, RESOURCE TO replication_user;
   GRANT CREATE TABLE, CREATE VIEW, CREATE SEQUENCE TO replication_user;
   
   -- Grant necessary privileges
   GRANT SELECT ON middleware_schema.* TO replication_user;
   ```

3. **Environment Configuration**
   ```env
   # Oracle Database Configuration
   ORACLE_HOST=your-oracle-host
   ORACLE_PORT=1521
   ORACLE_SERVICE_NAME=ORCL
   ORACLE_USERNAME=middleware_user
   ORACLE_PASSWORD=your_password
   ORACLE_CONNECTION_STRING=your-oracle-host:1521/ORCL

   # Target Database Configuration
   TARGET_DB_HOST=your-oracle-host
   TARGET_DB_PORT=1521
   TARGET_DB_SERVICE_NAME=ORCL
   TARGET_DB_USERNAME=replication_user
   TARGET_DB_PASSWORD=your_password
   TARGET_DB_SCHEMA=REPLICATION_SCHEMA

   # JWT Configuration
   JWT_SECRET=your_super_secret_jwt_key_here
   JWT_EXPIRES_IN=24h

   # Server Configuration
   PORT=3000
   NODE_ENV=development
   ```

## 🎯 Usage

### Starting the Application

```bash
# Development mode with auto-restart
npm run dev

# Production mode
npm start

# Run replication service only
npm run replicate
```

### Dashboard Access

1. **Open your browser** and navigate to `http://localhost:3000`
2. **Register a new user** or login with existing credentials
3. **Monitor replication** in the "Replication" section
4. **View data** in the "Data Tables" section

### Key Features

- **Real-time Monitoring**: Watch data sync in real-time
- **User Management**: Create and manage user accounts
- **Data Export**: Export data in JSON or CSV format
- **Health Checks**: Monitor system status and performance

## 📡 API Documentation

### 🔐 Authentication Endpoints

| Method | Endpoint | Description | Auth Required |
|--------|----------|-------------|---------------|
| `POST` | `/api/auth/login` | User login | ❌ |
| `POST` | `/api/auth/register` | User registration | ❌ |
| `POST` | `/api/auth/refresh` | Refresh JWT token | ❌ |
| `POST` | `/api/auth/logout` | User logout | ✅ |
| `GET` | `/api/auth/profile` | Get user profile | ✅ |
| `PUT` | `/api/auth/profile` | Update user profile | ✅ |

### 📊 Dashboard Endpoints

| Method | Endpoint | Description | Auth Required |
|--------|----------|-------------|---------------|
| `GET` | `/api/dashboard/stats` | Get dashboard statistics | ✅ |
| `GET` | `/api/dashboard/data/:table` | Get table data with pagination | ✅ |
| `GET` | `/api/dashboard/replication-status` | Get replication status | ✅ (Admin) |
| `GET` | `/api/dashboard/export/:table` | Export table data | ✅ |

### 🏥 System Endpoints

| Method | Endpoint | Description | Auth Required |
|--------|----------|-------------|---------------|
| `GET` | `/health` | System health status | ❌ |
| `GET` | `/` | API information | ❌ |

### WebSocket Events

- **Connection**: `ws://localhost:3000/ws`
- **Subscribe**: `{"type": "subscribe", "channels": ["replication_status", "data_updates"]}`
- **Updates**: Real-time replication status and data updates

## ⚙️ Configuration

### 🔄 Replication Settings

| Setting | Default | Description |
|---------|---------|-------------|
| `REPLICATION_INTERVAL` | 5000ms | Sync interval in milliseconds |
| `BATCH_SIZE` | 1000 | Records to process per batch |
| `MAX_RETRIES` | 3 | Maximum retry attempts for failed syncs |

### 🔒 Security Settings

| Setting | Default | Description |
|---------|---------|-------------|
| `JWT_SECRET` | - | Secret key for JWT token signing |
| `JWT_EXPIRES_IN` | 24h | Token expiration time |
| `bcryptRounds` | 12 | Password hashing rounds |

### 🗄️ Database Settings

| Setting | Description |
|---------|-------------|
| `ORACLE_HOST` | Oracle database host |
| `ORACLE_PORT` | Oracle database port (default: 1521) |
| `ORACLE_SERVICE_NAME` | Oracle service name |
| `TARGET_DB_SCHEMA` | Target schema for replicated data |

## 🗄️ Database Schema

### Users Table
```sql
CREATE TABLE users (
  id NUMBER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  username VARCHAR2(50) UNIQUE NOT NULL,
  email VARCHAR2(100) UNIQUE NOT NULL,
  password VARCHAR2(255) NOT NULL,
  role VARCHAR2(20) DEFAULT 'user' CHECK (role IN ('admin', 'user', 'viewer')),
  is_active NUMBER(1) DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  last_login TIMESTAMP
);
```

### Replicated Tables
The system automatically replicates the following tables from the middleware schema:
- `users` - User management
- `transactions` - Transaction data
- `orders` - Order information
- `products` - Product catalog
- `inventory` - Inventory levels
- `logs` - System logs

## 🛠️ Development

### Available Scripts

```bash
# Development mode with auto-restart
npm run dev

# Production mode
npm start

# Run replication service only
npm run replicate

# Run tests
npm test
```

### Project Structure

```
oracle-dashboard-replication/
├── src/
│   ├── config/          # Database and app configuration
│   ├── auth/            # Authentication service
│   ├── models/          # Data models
│   ├── replication/     # Data replication service
│   ├── routes/          # API routes
│   ├── utils/           # Utilities and helpers
│   └── server.js        # Main application server
├── public/
│   └── index.html       # Dashboard frontend
├── logs/                # Application logs
├── package.json         # Dependencies and scripts
├── env.example          # Environment configuration template
└── README.md            # This file
```

## 🐛 Troubleshooting

### Common Issues

| Issue | Solution |
|-------|----------|
| **Oracle Client Error** | Ensure Oracle Instant Client is installed and in PATH |
| **Database Connection Failed** | Verify credentials and network connectivity |
| **Replication Not Working** | Check table permissions and schema existence |
| **WebSocket Connection Failed** | Verify port availability and firewall settings |

### Logs

- `logs/app.log` - General application logs
- `logs/error.log` - Error logs only

## 🔒 Security

- ✅ JWT token authentication
- ✅ Password hashing with bcrypt
- ✅ Rate limiting
- ✅ Input validation
- ✅ SQL injection prevention
- ✅ CORS protection

### Production Checklist

- [ ] Change default JWT secret
- [ ] Use HTTPS
- [ ] Configure firewall rules
- [ ] Regular security updates
- [ ] Monitor access logs

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 📞 Support

- 🐛 **Bug Reports**: [Create an issue](https://github.com/yourusername/oracle-dashboard-replication/issues)
- 💡 **Feature Requests**: [Create an issue](https://github.com/yourusername/oracle-dashboard-replication/issues)
- 📖 **Documentation**: Check this README and inline code comments
- 🔧 **Oracle Issues**: Refer to [Oracle documentation](https://docs.oracle.com/)

## 🙏 Acknowledgments

- Oracle Corporation for the database technology
- Express.js team for the web framework
- All contributors and users of this project

---

<div align="center">
  <strong>⭐ Star this repository if you found it helpful!</strong>
</div>
