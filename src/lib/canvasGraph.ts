export function validateCanvasGraph(nodes: unknown, edges: unknown) {
  if (!Array.isArray(nodes) || !nodes.every(node =>
    node && typeof node.id === "string" && typeof node.data?.label === "string" &&
    typeof node.data.nodeType === "string" && Number.isFinite(node.position?.x) && Number.isFinite(node.position?.y)
  )) throw new Error("画布节点格式无效");
  if (!Array.isArray(edges) || !edges.every(edge =>
    edge && typeof edge.id === "string" && typeof edge.source === "string" && typeof edge.target === "string"
  )) throw new Error("画布连线格式无效");
}
