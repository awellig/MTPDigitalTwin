# MTP Digital Twin - Lonza Bioprocess Prototype

A complete **local, Azure-free** prototype demonstrating a Lonza-style manufacturing flow using **Node.js 20+, TypeScript, Vite, React, Chakra UI, React Flow v11, and Neo4j Desktop**.

## 🎯 Overview

This prototype demonstrates:
1. **D2O Recipe → MTP-lite Manifest** generation 
2. **Self-describing OPC UA simulation** from MTP manifest
3. **React Flow Digital Twin UI** with auto-generated HMI sidebars
4. **Neo4j semantic twin** for live data and insights

## 📁 Repository Structure

```
/biomanuf-proto/
  /data/                      # Sample data and manifests
    recipe_d2o.json          # Input D2O recipe
    mtp_manifest.json        # Generated MTP manifest
  /packages/
    /shared/                 # Shared types, utilities, theme
    /mtp/                    # D2O → MTP-lite generator
    /opcua-server/           # OPC UA simulation server
    /hmi-gateway/            # WebSocket/REST bridge
    /twin-ui/                # React Digital Twin UI
    /neo4j-sync/             # Graph database sync
  package.json               # Root workspace configuration
  README.md                  # This file
```

## 🚀 Quick Start

### Prerequisites

1. **Node.js 20+** and **npm 9+**
2. **Neo4j Desktop** installed and running on `bolt://localhost:7687`
   - Create a new database named `mtp-twin`
   - Set password to `password` (or update `.env`)

### Installation

```bash
# Clone and install all dependencies
npm install

# Install packages in all workspaces
npm run install:all

# Build shared packages
npm run build:all

# Generate MTP manifest from D2O recipe
npm run gen:mtp
```

### Start Development Environment

```bash
# Start all services concurrently
npm run dev
```

This starts:
- **OPC UA Server** on `opc.tcp://localhost:4840`
- **HMI Gateway** on `http://localhost:3001`
- **React UI** on `http://localhost:5173`
- **Neo4j Sync** service

### Access the Application

1. **Digital Twin UI**: Open http://localhost:5173
2. **Neo4j Browser**: Open Neo4j Desktop → Open Browser
3. **API Health**: Check http://localhost:3001/health

## 🧪 Demo Scenarios

### 1. Bioreactor Temperature Control
1. Click on **RM-01** node in React Flow canvas
2. Adjust **Temp SP** slider above 38°C
3. Watch **TempHigh** alarm activate
4. Lower temperature setpoint to clear alarm

### 2. Chromatography Peak Capture
1. Select **CH-01** chromatography node  
2. Click **Prime** → **Load** → **Elute** buttons
3. Monitor **UV280** trend for protein peak
4. Observe pressure response to flow changes

### 3. Filter Integrity Test
1. Click **SF-01** sterile filtration node
2. Run **Integrity Test** button
3. Watch **ΔP** and **Flow Rate** responses
4. Check pass/fail status

## 🏗️ Architecture

### Equipment Modules

| Module | Class | Description | Key Parameters |
|--------|-------|-------------|----------------|
| **RM-01** | ReactorModule | Bioreactor | Temperature, pH, DO, RPM |
| **BP-01** | BufferPrep | Buffer Tank | Level, pH, Conductivity |
| **CH-01** | Chromatography | Protein Purification | Flow, UV280, Pressure |
| **SF-01** | SterileFiltration | Final Filtration | ΔP, Flow, Integrity |

### Data Flow

```
D2O Recipe → MTP Generator → OPC UA Server
     ↓              ↓              ↓
   (JSON)      (Manifest)    (Simulation)
     ↓              ↓              ↓
 Neo4j Sync ← HMI Gateway ← React Flow UI
```

### Technology Stack

- **Backend**: Node.js + TypeScript + node-opcua
- **Frontend**: React + Vite + Chakra UI + React Flow v11
- **Database**: Neo4j Desktop (Bolt protocol)
- **Styling**: Apple-like minimalism + Capgemini blue (`#0F71CB`)
- **State**: Zustand for React state management

## 🛠️ Development Commands

### Root Level
```bash
npm run dev                 # Start all services
npm run gen:mtp             # Generate MTP from D2O recipe
npm run build:all           # Build all packages
npm run install:all         # Install all package dependencies
```

### Individual Services
```bash
npm run dev:ua              # OPC UA server only
npm run dev:gw              # HMI gateway only  
npm run dev:ui              # React UI only
npm run dev:sync            # Neo4j sync only
```

### Package Development
```bash
cd packages/shared && npm run build    # Build shared types
cd packages/mtp && npm run generate    # Generate manifest
cd packages/twin-ui && npm run dev     # UI development
```

## 📊 Data Models

### D2O Recipe Structure
```json
{
  "recipeId": "REC-LONZA-001",
  "name": "Monoclonal Antibody Production",
  "equipment": ["BP-01", "RM-01", "CH-01", "SF-01"],
  "steps": [
    {
      "id": "STEP-001",
      "equipment": "BP-01",
      "operation": "Fill",
      "parameters": { "targetVolume": 800 }
    }
  ]
}
```

### MTP Manifest Structure
```json
{
  "manifestId": "MTP-D2O-REC-LONZA-001",
  "modules": [
    {
      "name": "RM-01",
      "class": "ReactorModule",
      "parameters": [...],
      "services": [...],
      "alarms": [...],
      "processDisplays": [...]
    }
  ]
}
```

## 🎨 UI Components

### React Flow Canvas
- **Equipment Nodes**: Colored by type (Reactor=Blue, Buffer=Cyan, etc.)
- **Animated Edges**: Show active material transfers
- **MiniMap**: Overview navigation
- **Node Selection**: Click to open HMI sidebar

### HMI Sidebar Widgets
- **Gauge**: Circular indicators for PV values
- **Slider**: Setpoint adjustment with live validation
- **Numeric**: Precise value display/entry
- **Button**: Service execution (Start, Stop, SIP, etc.)
- **Alarm**: Status indicators with severity colors
- **Trend**: Real-time charting with multiple series

### Design System
- **Colors**: Capgemini blue (`#0F71CB`) primary, clean neutrals
- **Typography**: Apple system fonts (-apple-system, Segoe UI)
- **Spacing**: 8pt grid system for consistent layout
- **Shadows**: Subtle, layered depth
- **Motion**: Smooth transitions with framer-motion

## 🗄️ Neo4j Schema

### Node Types
```cypher
(:Module {name, class, nodeId, lastUpdated})
(:Parameter {name, nodeId, value, unit, dataType, lastUpdated})
(:Service {name, nodeId, lastExecuted})
(:Alarm {name, nodeId, active, severity, lastTriggered})
(:Widget {id, kind, label, bind, invoke})
```

### Relationships
```cypher
(Module)-[:EXPOSES]->(Parameter|Service|Alarm)
(Parameter|Service)-[:DISPLAYED_AS]->(Widget)
```

### Sample Queries
```cypher
// Active alarms across all equipment
MATCH (a:Alarm {active: true})
RETURN a.name, a.severity, a.lastTriggered

// Parameter values for RM-01
MATCH (m:Module {name: 'RM-01'})-[:EXPOSES]->(p:Parameter)
RETURN p.name, p.value, p.unit, p.lastUpdated
```

## 🔧 Configuration

### Environment Variables (`.env`)
```bash
# Neo4j Connection
NEO4J_URI=bolt://localhost:7687
NEO4J_USER=neo4j
NEO4J_PASSWORD=password

# OPC UA Endpoint
OPCUA_ENDPOINT=opc.tcp://localhost:4840

# HMI Gateway Port
HMI_GATEWAY_PORT=3001
```

### Neo4j Setup
1. Install Neo4j Desktop
2. Create new database: `mtp-twin`
3. Start database
4. Set authentication: neo4j/password
5. Schema auto-initializes on first sync

## 🚨 Troubleshooting

### Common Issues

**OPC UA Connection Failed**
```bash
# Check if server is running
npm run dev:ua
# Verify endpoint: opc.tcp://localhost:4840
```

**Neo4j Connection Error**
```bash
# Verify Neo4j Desktop is running
# Check database status in Neo4j Desktop
# Confirm credentials in .env file
```

**React UI Build Errors**
```bash
# Clear and reinstall dependencies
cd packages/twin-ui
rm -rf node_modules
npm install
```

**WebSocket Connection Issues**
```bash
# Check HMI Gateway status
curl http://localhost:3001/health
# Verify CORS settings for localhost:5173
```

### Debug Mode
```bash
# Enable verbose logging
export LOG_LEVEL=debug
npm run dev
```

## 📈 Performance Monitoring

### Key Metrics
- **OPC UA**: 250ms update rate, ~100 variables
- **WebSocket**: Real-time value streaming
- **Neo4j**: Batch updates every 5 seconds
- **React**: 60fps smooth animations

### Memory Usage
- **OPC UA Server**: ~50MB baseline
- **HMI Gateway**: ~30MB + connections
- **React UI**: ~100MB in browser
- **Neo4j Sync**: ~20MB + graph data

## 🛡️ Security Notes

**Development Only**: This prototype uses:
- No OPC UA security (SecurityPolicy: None)
- Basic Neo4j authentication
- CORS enabled for localhost
- Unencrypted WebSocket connections

**Production Considerations**:
- Enable OPC UA security certificates
- Use Neo4j encryption and proper authentication
- Implement HTTPS/WSS
- Add input validation and rate limiting

## 🔄 Future Enhancements

### Planned Features
- [ ] **Batch Management**: Recipe execution tracking
- [ ] **Alarm Management**: Acknowledgment and history
- [ ] **Trend Analytics**: Statistical process control
- [ ] **Recipe Designer**: Visual D2O recipe builder
- [ ] **Mobile UI**: Responsive operator interface
- [ ] **Cloud Deployment**: Azure/AWS containerization

### Integration Opportunities
- **PI System**: Historian connectivity
- **LIMS**: Laboratory data integration  
- **MES**: Manufacturing execution system
- **ERP**: Enterprise resource planning

## 📝 License

MIT License - See LICENSE file for details.

## 🤝 Contributing

1. Fork the repository
2. Create feature branch (`git checkout -b feature/amazing-feature`)
3. Commit changes (`git commit -m 'Add amazing feature'`)
4. Push to branch (`git push origin feature/amazing-feature`)
5. Open Pull Request

## 📞 Support

- **Issues**: GitHub Issues
- **Documentation**: `/docs` folder
- **Examples**: `/examples` folder

---

**Built with ❤️ by the Capgemini Digital Manufacturing Team**