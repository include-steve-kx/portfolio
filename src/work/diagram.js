const namespace = 'http://www.w3.org/2000/svg';
const svgElement = (name, attributes = {}) => {
  const element = document.createElementNS(namespace, name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
};

export function createDiagram(project) {
  const diagram = project.diagram;
  const figure = document.createElement('figure'); figure.className = 'mechanism-diagram';
  if (!diagram?.nodes?.length) return figure;
  const columns = diagram.layout?.columns || Math.min(3, diagram.nodes.length);
  const rows = diagram.layout?.rows || Math.ceil(diagram.nodes.length / columns);
  const rowGap = diagram.layout?.rowGap || 155;
  const width = 1200, height = 70 + rows * rowGap;
  const svg = svgElement('svg', { viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': diagram.title || `How ${project.title} works` });
  const defs = svgElement('defs');
  const marker = svgElement('marker', { id: `${project.id}-flow-arrow`, viewBox: '0 0 10 10', refX: '8', refY: '5', markerWidth: '7', markerHeight: '7', orient: 'auto-start-reverse' });
  marker.append(svgElement('path', { d: 'M 0 1 L 8 5 L 0 9', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.5' })); defs.append(marker); svg.append(defs);
  const positions = new Map();
  diagram.nodes.forEach((node, index) => {
    const defaultRow = Math.floor(index / columns), defaultColumn = defaultRow % 2 ? columns - 1 - index % columns : index % columns;
    const [column, row] = diagram.layout?.positions?.[node.id] || [defaultColumn, defaultRow];
    positions.set(node.id, { x: 30 + column * 400, y: 35 + row * rowGap, width: 340, height: 95 });
  });
  const edges = diagram.edges?.length ? diagram.edges : diagram.nodes.slice(1).map((node, index) => ({ from: diagram.nodes[index].id, to: node.id }));
  for (const edge of edges) {
    const from = positions.get(edge.from || edge.source), to = positions.get(edge.to || edge.target);
    if (!from || !to) continue;
    let path;
    if (Math.abs(from.y - to.y) < 10) {
      const forward = to.x > from.x;
      const x1 = forward ? from.x + from.width : from.x, x2 = forward ? to.x : to.x + to.width;
      path = `M${x1},${from.y + 47.5} L${x2},${to.y + 47.5}`;
    } else {
      const elbow = from.y + (diagram.layout ? 95 + (rowGap - 95) / 2 : 120);
      path = `M${from.x + 170},${from.y + 95} L${from.x + 170},${elbow} L${to.x + 170},${elbow} L${to.x + 170},${to.y}`;
    }
    svg.append(svgElement('path', { d: path, fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'marker-end': `url(#${project.id}-flow-arrow)`, class: 'diagram-connector' }));
  }
  for (const node of diagram.nodes) {
    const position = positions.get(node.id);
    const group = svgElement('g');
    group.append(svgElement('rect', { x: position.x, y: position.y, width: position.width, height: position.height, rx: '3', class: 'diagram-node' }));
    const title = svgElement('text', { x: position.x + 18, y: position.y + 36, class: 'diagram-node-title' }); title.textContent = node.label || node.title || node.id;
    const detail = svgElement('text', { x: position.x + 18, y: position.y + 65, class: 'diagram-node-detail' }); detail.textContent = node.detail || node.description || '';
    group.append(title, detail); svg.append(group);
  }
  const caption = document.createElement('figcaption'); caption.textContent = diagram.caption || '';
  const labels = new Map(diagram.nodes.map(node => [node.id, node.label || node.title || node.id]));
  const list = document.createElement('ol'); list.className = 'diagram-text sr-only';
  list.setAttribute('aria-label', `${diagram.title || project.title}: systems and connections`);
  for (const node of diagram.nodes) {
    const item = document.createElement('li');
    const title = document.createElement('strong'); title.textContent = node.label || node.title || node.id;
    item.append(title, document.createTextNode(` — ${node.detail || node.description || ''}`));
    for (const edge of edges.filter(edge => (edge.from || edge.source) === node.id)) {
      const destination = labels.get(edge.to || edge.target);
      if (!destination) continue;
      const connection = document.createElement('p'); connection.className = 'diagram-connection';
      connection.textContent = `${labels.get(node.id)} connects to ${destination}.`;
      item.append(connection);
    }
    list.append(item);
  }
  figure.append(svg, list, caption);
  return figure;
}
