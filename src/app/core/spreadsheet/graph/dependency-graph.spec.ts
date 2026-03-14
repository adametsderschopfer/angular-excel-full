import { DependencyGraph } from './dependency-graph';

describe('DependencyGraph', () => {
  it('collects transitive dependents', () => {
    const graph = new DependencyGraph();
    graph.updateDependencies('S:1:0', ['S:0:0']);
    graph.updateDependencies('S:2:0', ['S:1:0']);
    graph.updateDependencies('S:3:0', ['S:2:0']);

    const affected = Array.from(graph.collectAffected(['S:0:0']));
    expect(affected).toContain('S:0:0');
    expect(affected).toContain('S:1:0');
    expect(affected).toContain('S:2:0');
    expect(affected).toContain('S:3:0');
  });

  it('marks cycles outside topological order', () => {
    const graph = new DependencyGraph();
    graph.updateDependencies('S:0:0', ['S:1:0']);
    graph.updateDependencies('S:1:0', ['S:0:0']);

    const result = graph.topologicallySort(['S:0:0', 'S:1:0']);
    expect(result.order).toEqual([]);
    expect(result.cyclic).toContain('S:0:0');
    expect(result.cyclic).toContain('S:1:0');
  });
});
