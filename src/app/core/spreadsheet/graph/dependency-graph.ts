export class DependencyGraph {
  private readonly precedents = new Map<string, Set<string>>();
  private readonly dependents = new Map<string, Set<string>>();

  updateDependencies(node: string, dependencies: Iterable<string>): void {
    const nextDependencies = new Set(dependencies);
    const previousDependencies = this.precedents.get(node) ?? new Set<string>();

    for (const dependency of previousDependencies) {
      if (!nextDependencies.has(dependency)) {
        this.dependents.get(dependency)?.delete(node);
      }
    }

    for (const dependency of nextDependencies) {
      const nodes = this.dependents.get(dependency) ?? new Set<string>();
      nodes.add(node);
      this.dependents.set(dependency, nodes);
    }

    this.precedents.set(node, nextDependencies);
  }

  removeNode(node: string): void {
    for (const precedent of this.precedents.get(node) ?? []) {
      this.dependents.get(precedent)?.delete(node);
    }
    this.precedents.delete(node);

    const directDependents = this.dependents.get(node) ?? new Set<string>();
    for (const dependent of directDependents) {
      this.precedents.get(dependent)?.delete(node);
    }
    this.dependents.delete(node);
  }

  getPrecedents(node: string): Set<string> {
    return new Set(this.precedents.get(node) ?? []);
  }

  getDependents(node: string): Set<string> {
    return new Set(this.dependents.get(node) ?? []);
  }

  collectAffected(startNodes: Iterable<string>): Set<string> {
    const visited = new Set<string>();
    const queue = [...startNodes];

    while (queue.length > 0) {
      const node = queue.shift();
      if (!node || visited.has(node)) {
        continue;
      }
      visited.add(node);
      for (const dependent of this.dependents.get(node) ?? []) {
        queue.push(dependent);
      }
    }

    return visited;
  }

  topologicallySort(nodes: Iterable<string>): { order: string[]; cyclic: string[] } {
    const nodeSet = new Set(nodes);
    const indegree = new Map<string, number>();

    for (const node of nodeSet) {
      const count = Array.from(this.precedents.get(node) ?? []).filter((dependency) => nodeSet.has(dependency)).length;
      indegree.set(node, count);
    }

    const queue = Array.from(nodeSet).filter((node) => (indegree.get(node) ?? 0) === 0);
    const order: string[] = [];

    while (queue.length > 0) {
      const node = queue.shift()!;
      order.push(node);
      for (const dependent of this.dependents.get(node) ?? []) {
        if (!nodeSet.has(dependent)) {
          continue;
        }
        const nextDegree = (indegree.get(dependent) ?? 0) - 1;
        indegree.set(dependent, nextDegree);
        if (nextDegree === 0) {
          queue.push(dependent);
        }
      }
    }

    const cyclic = Array.from(nodeSet).filter((node) => !order.includes(node));
    return { order, cyclic };
  }
}

