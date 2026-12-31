import test from 'node:test'
import assert from 'node:assert/strict'
import {network,step,labels} from '../src/pages/graphLayout.ts'

const rows=Array.from({length:24},(_,i)=>({
  title:'Investigate a long workspace title '+i,
  urls:['https://site'+(i%6)+'.example/test','https://site'+(i%6)+'.example/test']
}))

test('dragged node stays pinned as its neighbors follow',()=>{
  const graph=network(rows,800,500)
  assert.equal(graph.nodes.length,36)
  assert.equal(graph.edges.length,48)
  const [grabbed]=graph.nodes
  const start=grabbed.links.map(n=>n.x)
  const x=grabbed.x+=220
  for(let i=0;i<15;i++) step(graph,grabbed)
  assert.equal(grabbed.x,x)
  grabbed.links.forEach((n,i)=>assert.ok(n.x>start[i]+10))
  assert.ok(graph.nodes.every(n=>Number.isFinite(n.x+n.y)))
})

for(const width of [300,900]) test('labels fit without overlap at width '+width,()=>{
  const {nodes,fit}=network(rows,width,360)
  const points=nodes.map(node=>({node,x:node.x*fit,y:node.y*fit,r:8}))
  const shown=labels(points,width,360,s=>s.length*7)
  assert.ok(shown.length>0)
  if(width===300) assert.ok(shown.length<nodes.length)
  for(const [i,{box:b}] of shown.entries()){
    assert.ok(Math.abs(b.x)+b.w<=width/2 && Math.abs(b.y)+b.h<=180)
    for(const {box:a} of shown.slice(0,i))
      assert.ok(Math.abs(b.x-a.x)>=b.w+a.w || Math.abs(b.y-a.y)>=b.h+a.h)
    for(const p of points)
      assert.ok(Math.abs(b.x-p.x)>=b.w+p.r || Math.abs(b.y-p.y)>=b.h+p.r)
  }
})
