import { parentDirectory, type ImageSource } from '@/features/image/batchFiles'
export interface FolderNode {
  name: string
  path: string
  children: FolderNode[]
}
export function buildFolderTree(sources: ImageSource[]): FolderNode[] {
  const roots: FolderNode[] = []
  const byPath = new Map<string, FolderNode>()
  for (const source of sources) {
    const parts = parentDirectory(source.relativePath).split('/').filter(Boolean)
    let path = '', children = roots
    for (const name of parts) {
      path = path ? `${path}/${name}` : name
      let node = byPath.get(path)
      if (!node) {
        node = { name, path, children: [] }
        byPath.set(path, node)
        children.push(node)
      }
      children = node.children
    }
  }
  return roots
}
