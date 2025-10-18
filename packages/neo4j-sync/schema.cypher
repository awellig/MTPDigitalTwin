// Neo4j Schema for MTP Digital Twin
// Create constraints and indexes for optimal performance

// Module constraints
CREATE CONSTRAINT module_nodeid IF NOT EXISTS FOR (m:Module) REQUIRE m.nodeId IS UNIQUE;
CREATE CONSTRAINT module_name IF NOT EXISTS FOR (m:Module) REQUIRE m.name IS UNIQUE;

// Parameter constraints  
CREATE CONSTRAINT parameter_nodeid IF NOT EXISTS FOR (p:Parameter) REQUIRE p.nodeId IS UNIQUE;

// Service constraints
CREATE CONSTRAINT service_nodeid IF NOT EXISTS FOR (s:Service) REQUIRE s.nodeId IS UNIQUE;

// Alarm constraints
CREATE CONSTRAINT alarm_nodeid IF NOT EXISTS FOR (a:Alarm) REQUIRE a.nodeId IS UNIQUE;

// Widget constraints
CREATE CONSTRAINT widget_id IF NOT EXISTS FOR (w:Widget) REQUIRE w.id IS UNIQUE;

// Indexes for better query performance
CREATE INDEX module_class IF NOT EXISTS FOR (m:Module) ON (m.class);
CREATE INDEX parameter_module IF NOT EXISTS FOR (p:Parameter) ON (p.moduleNodeId);
CREATE INDEX parameter_name IF NOT EXISTS FOR (p:Parameter) ON (p.name);
CREATE INDEX alarm_severity IF NOT EXISTS FOR (a:Alarm) ON (a.severity);
CREATE INDEX widget_kind IF NOT EXISTS FOR (w:Widget) ON (w.kind);

// Sample queries for validation

// Find all parameters for a specific module
// MATCH (m:Module {name: 'RM-01'})-[:EXPOSES]->(p:Parameter)
// RETURN m.name, p.name, p.value, p.unit, p.lastUpdated

// Find all active alarms
// MATCH (a:Alarm {active: true})
// RETURN a.name, a.severity, a.lastTriggered

// Find all widgets that display a specific parameter
// MATCH (p:Parameter {name: 'TemperaturePV'})-[:DISPLAYED_AS]->(w:Widget)
// RETURN p.nodeId, w.kind, w.label

// Get full equipment hierarchy
// MATCH (m:Module)-[:EXPOSES]->(element)
// WHERE element:Parameter OR element:Service OR element:Alarm
// RETURN m.name, m.class, collect(element.name) as elements