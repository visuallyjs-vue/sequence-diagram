import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { exportMermaid, importMermaid } from '../src/sequence/mermaid-codec.js'

test('the sample retains participants, messages and fragments through Mermaid', () => {
  const original = JSON.parse(readFileSync(new URL('../public/dataset.json', import.meta.url)))
  const { data, autoNumber } = importMermaid(exportMermaid(original, { autoNumber: true }))
  assert.equal(autoNumber, true)
  assert.deepEqual(data.groups.map(g => g.name), original.groups.map(g => g.name))
  assert.deepEqual(data.nodes.map(n => n.type).sort(), original.nodes.map(n => n.type).sort())
  const messages = graph => graph.edges.map(e => [e.source, e.target, e.type, e.data.label])
  assert.deepEqual(messages(data), messages(original))
})

test('ordinary dashed replies remain replies', () => {
  const { data } = importMermaid('sequenceDiagram\nA-->>B: received')
  assert.equal(data.edges[0].type, 'reply')
})
