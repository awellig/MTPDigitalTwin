import neo4j from 'neo4j-driver';
import { readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { MTPManifest, MTPManifestSchema, TimeUtils } from '@biomanuf/shared';

export class Neo4jSync {
  private driver: neo4j.Driver;
  private session?: neo4j.Session;

  constructor(
    private uri: string = 'bolt://localhost:7687',
    private username: string = 'neo4j',
    private password: string = 'password'
  ) {
    this.driver = neo4j.driver(
      this.uri,
      neo4j.auth.basic(this.username, this.password),
      {
        disableLosslessIntegers: true
      }
    );
  }

  async connect(): Promise<void> {
    try {
      this.session = this.driver.session();
      await this.session.run('RETURN 1');
      console.log('Connected to Neo4j');
    } catch (error) {
      console.error('Failed to connect to Neo4j:', error);
      throw error;
    }
  }

  async disconnect(): Promise<void> {
    if (this.session) {
      await this.session.close();
    }
    await this.driver.close();
    console.log('Disconnected from Neo4j');
  }

  async initializeSchema(): Promise<void> {
    if (!this.session) {
      throw new Error('Not connected to Neo4j');
    }

    try {
      const schemaPath = join(__dirname, '../schema.cypher');
      
      if (!existsSync(schemaPath)) {
        console.warn('Schema file not found, creating basic constraints');
        await this.createBasicConstraints();
        return;
      }

      const schemaContent = readFileSync(schemaPath, 'utf-8');
      const statements = schemaContent
        .split(';')
        .map(stmt => stmt.trim())
        .filter(stmt => stmt && !stmt.startsWith('//'));

      for (const statement of statements) {
        if (statement) {
          try {
            await this.session.run(statement);
          } catch (error) {
            // Ignore constraint already exists errors
            if (!error.message.includes('already exists')) {
              console.warn('Schema statement warning:', error.message);
            }
          }
        }
      }

      console.log('Neo4j schema initialized');
    } catch (error) {
      console.error('Error initializing schema:', error);
      throw error;
    }
  }

  private async createBasicConstraints(): Promise<void> {
    if (!this.session) return;

    const constraints = [
      'CREATE CONSTRAINT module_nodeid IF NOT EXISTS FOR (m:Module) REQUIRE m.nodeId IS UNIQUE',
      'CREATE CONSTRAINT parameter_nodeid IF NOT EXISTS FOR (p:Parameter) REQUIRE p.nodeId IS UNIQUE',
      'CREATE CONSTRAINT service_nodeid IF NOT EXISTS FOR (s:Service) REQUIRE s.nodeId IS UNIQUE',
      'CREATE CONSTRAINT alarm_nodeid IF NOT EXISTS FOR (a:Alarm) REQUIRE a.nodeId IS UNIQUE'
    ];

    for (const constraint of constraints) {
      try {
        await this.session.run(constraint);
      } catch (error) {
        // Ignore if constraint already exists
      }
    }
  }

  async syncManifest(manifest: MTPManifest): Promise<void> {
    if (!this.session) {
      throw new Error('Not connected to Neo4j');
    }

    try {
      const tx = this.session.beginTransaction();

      try {
        // Clear existing data (optional - comment out for incremental sync)
        // await tx.run('MATCH (n) DETACH DELETE n');

        // Sync each module
        for (const module of manifest.modules) {
          await this.syncModule(tx, module);
        }

        await tx.commit();
        console.log(`Synced ${manifest.modules.length} modules to Neo4j`);
      } catch (error) {
        await tx.rollback();
        throw error;
      }
    } catch (error) {
      console.error('Error syncing manifest:', error);
      throw error;
    }
  }

  private async syncModule(tx: neo4j.Transaction, module: any): Promise<void> {
    // Create/update module node
    await tx.run(`
      MERGE (m:Module {nodeId: $nodeId})
      SET m.name = $name,
          m.class = $class,
          m.description = $description,
          m.lastUpdated = $timestamp
    `, {
      nodeId: module.name, // Using name as nodeId for modules
      name: module.name,
      class: module.class,
      description: module.description || '',
      timestamp: TimeUtils.now()
    });

    // Sync parameters
    for (const param of module.parameters) {
      await tx.run(`
        MERGE (p:Parameter {nodeId: $nodeId})
        SET p.name = $name,
            p.dataType = $dataType,
            p.unit = $unit,
            p.readOnly = $readOnly,
            p.moduleNodeId = $moduleNodeId,
            p.min = $min,
            p.max = $max,
            p.precision = $precision,
            p.default = $default,
            p.lastUpdated = $timestamp
        WITH p
        MATCH (m:Module {nodeId: $moduleNodeId})
        MERGE (m)-[:EXPOSES]->(p)
      `, {
        nodeId: param.nodeId,
        name: param.name,
        dataType: param.dataType,
        unit: param.unit || '',
        readOnly: param.readOnly || false,
        moduleNodeId: module.name,
        min: param.min,
        max: param.max,
        precision: param.precision,
        default: param.default,
        timestamp: TimeUtils.now()
      });
    }

    // Sync services
    for (const service of module.services) {
      await tx.run(`
        MERGE (s:Service {nodeId: $nodeId})
        SET s.name = $name,
            s.moduleNodeId = $moduleNodeId,
            s.lastUpdated = $timestamp
        WITH s
        MATCH (m:Module {nodeId: $moduleNodeId})
        MERGE (m)-[:EXPOSES]->(s)
      `, {
        nodeId: service.methodNodeId,
        name: service.name,
        moduleNodeId: module.name,
        timestamp: TimeUtils.now()
      });
    }

    // Sync alarms
    for (const alarm of module.alarms) {
      await tx.run(`
        MERGE (a:Alarm {nodeId: $nodeId})
        SET a.name = $name,
            a.severity = $severity,
            a.description = $description,
            a.moduleNodeId = $moduleNodeId,
            a.active = false,
            a.lastUpdated = $timestamp
        WITH a
        MATCH (m:Module {nodeId: $moduleNodeId})
        MERGE (m)-[:EXPOSES]->(a)
      `, {
        nodeId: alarm.nodeId,
        name: alarm.name,
        severity: alarm.severity,
        description: alarm.description || '',
        moduleNodeId: module.name,
        timestamp: TimeUtils.now()
      });
    }

    // Sync HMI widgets
    for (const display of module.processDisplays) {
      for (const widget of display.widgets) {
        const widgetId = `${module.name}.${display.page}.${widget.label}`;
        
        await tx.run(`
          MERGE (w:Widget {id: $id})
          SET w.kind = $kind,
              w.label = $label,
              w.bind = $bind,
              w.invoke = $invoke,
              w.moduleNodeId = $moduleNodeId,
              w.page = $page,
              w.min = $min,
              w.max = $max,
              w.step = $step,
              w.precision = $precision,
              w.lastUpdated = $timestamp
        `, {
          id: widgetId,
          kind: widget.kind,
          label: widget.label,
          bind: widget.bind || '',
          invoke: widget.invoke || '',
          moduleNodeId: module.name,
          page: display.page,
          min: widget.min,
          max: widget.max,
          step: widget.step,
          precision: widget.precision,
          timestamp: TimeUtils.now()
        });

        // Link widget to parameter/service if applicable
        if (widget.bind) {
          await tx.run(`
            MATCH (w:Widget {id: $widgetId})
            MATCH (p:Parameter {nodeId: $paramNodeId})
            MERGE (p)-[:DISPLAYED_AS]->(w)
          `, {
            widgetId,
            paramNodeId: widget.bind
          });
        }

        if (widget.invoke) {
          await tx.run(`
            MATCH (w:Widget {id: $widgetId})
            MATCH (s:Service {nodeId: $serviceNodeId})
            MERGE (s)-[:DISPLAYED_AS]->(w)
          `, {
            widgetId,
            serviceNodeId: widget.invoke
          });
        }
      }
    }
  }

  async updateParameterValue(nodeId: string, value: any): Promise<void> {
    if (!this.session) {
      throw new Error('Not connected to Neo4j');
    }

    try {
      await this.session.run(`
        MATCH (p:Parameter {nodeId: $nodeId})
        SET p.value = $value,
            p.lastUpdated = $timestamp
      `, {
        nodeId,
        value,
        timestamp: TimeUtils.now()
      });
    } catch (error) {
      console.error(`Error updating parameter ${nodeId}:`, error);
    }
  }

  async updateAlarmState(nodeId: string, active: boolean): Promise<void> {
    if (!this.session) {
      throw new Error('Not connected to Neo4j');
    }

    try {
      await this.session.run(`
        MATCH (a:Alarm {nodeId: $nodeId})
        SET a.active = $active,
            a.lastTriggered = CASE WHEN $active THEN $timestamp ELSE a.lastTriggered END,
            a.lastUpdated = $timestamp
      `, {
        nodeId,
        active,
        timestamp: TimeUtils.now()
      });
    } catch (error) {
      console.error(`Error updating alarm ${nodeId}:`, error);
    }
  }

  async getModuleStatus(): Promise<any[]> {
    if (!this.session) {
      throw new Error('Not connected to Neo4j');
    }

    const result = await this.session.run(`
      MATCH (m:Module)
      OPTIONAL MATCH (m)-[:EXPOSES]->(p:Parameter)
      OPTIONAL MATCH (m)-[:EXPOSES]->(a:Alarm {active: true})
      RETURN m.name as module,
             m.class as class,
             count(DISTINCT p) as parameters,
             count(DISTINCT a) as activeAlarms,
             m.lastUpdated as lastUpdated
      ORDER BY m.name
    `);

    return result.records.map(record => ({
      module: record.get('module'),
      class: record.get('class'),
      parameters: record.get('parameters').low || record.get('parameters'),
      activeAlarms: record.get('activeAlarms').low || record.get('activeAlarms'),
      lastUpdated: record.get('lastUpdated')
    }));
  }
}