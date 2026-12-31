import {test} from 'node:test';
import assert from 'node:assert/strict';
import {visoraConfig} from '../vite.config.ts';

test('Studio V3 cannot enable inference in default, preview or production; only isolated injected transport',()=>{
  const dev={command:'serve' as const,mode:'development'};
  const key='import.meta.env.VISORA_STUDIO_TEST';
  assert.equal(visoraConfig()(dev).define[key],'false');
  const mock=async()=>new Response('test');
  const offline=visoraConfig(undefined,undefined,undefined,undefined,mock);
  assert.equal(offline(dev).define[key],'true');
  assert.equal(offline({...dev,isPreview:true}).define[key],'false');
  assert.equal(offline({command:'build',mode:'production'}).define[key],'false');
  assert.throws(()=>visoraConfig(undefined,undefined,undefined,undefined,fetch)(dev));
  assert.throws(()=>visoraConfig(undefined,undefined,undefined,mock,mock)(dev));
});
