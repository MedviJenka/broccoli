import type { GraphLink, GraphNode } from '@/types/graph';

export function linkEndpointId(endpoint: string | GraphNode): string {
  return typeof endpoint === 'object' ? endpoint.id : endpoint;
}

export function getNeighbors(
  nodeId: string,
  nodes: GraphNode[],
  links: GraphLink[],
): GraphNode[] {
  const neighborIds = new Set<string>();
  for (const link of links) {
    const sourceId = linkEndpointId(link.source);
    const targetId = linkEndpointId(link.target);
    if (sourceId === nodeId) neighborIds.add(targetId);
    if (targetId === nodeId) neighborIds.add(sourceId);
  }
  const nodesById = new Map(nodes.map(node => [node.id, node]));
  return [...neighborIds]
    .map(id => nodesById.get(id))
    .filter((node): node is GraphNode => node !== undefined);
}

export function getParentNode(
  node: GraphNode,
  nodesById: Map<string, GraphNode>,
): GraphNode | null {
  if (!node.parentId) return null;
  return nodesById.get(node.parentId) ?? null;
}

export function getNodesByFilePath(filePath: string, nodes: GraphNode[]): GraphNode[] {
  if (!filePath) return [];
  return nodes.filter(node => node.filePath === filePath);
}

export function computeConnectedSet(nodeId: string, links: GraphLink[]): Set<string> {
  const connected = new Set<string>([nodeId]);
  for (const link of links) {
    const sourceId = linkEndpointId(link.source);
    const targetId = linkEndpointId(link.target);
    if (sourceId === nodeId) connected.add(targetId);
    if (targetId === nodeId) connected.add(sourceId);
  }
  return connected;
}

export function buildNodesById(nodes: GraphNode[]): Map<string, GraphNode> {
  return new Map(nodes.map(node => [node.id, node]));
}
