import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseInquiry,limited} from '../lib/validate.ts';
const good:Record<string,string>={name:'Test User',email:'a@b.co',service:'S',details:'x'.repeat(25)};
const run=(o:Record<string,string>={})=>parseInquiry(k=>({...good,...o})[k],['S']);
test('accepts valid input',()=>assert.ok(run()));
test('rejects bad input',()=>{for(const o of [{email:'bad'},{email:'a@b.co,c@d.co'},{name:'x'},{service:'other'},{details:'short'},{phone:'abc'}] as Record<string,string>[])assert.equal(run(o),null);});
test('strips header newlines',()=>assert.equal(run({name:'ab\r\nBcc: x'})?.name,'ab Bcc: x'));
test('rate limits the sixth request',()=>{for(let i=0;i<5;i++)assert.equal(limited('ip',1000),false);assert.equal(limited('ip',1000),true);});
