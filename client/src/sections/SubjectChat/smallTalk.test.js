import assert from 'node:assert/strict';
import { it } from 'node:test';
import { smallTalkIn } from './smallTalk.js';

it('knows a greeting, thanks and a question about itself in four languages', () => {
  const cases = {
    salam: 'hello',
    'SALAM!': 'hello',
    'Saalaam qardaş': 'hello',
    'Hello there :)': 'hello',
    'Labas rytas': 'hello',
    'Günaydın': 'hello',
    'Salam, necəsən?': 'howAreYou',
    "How's it going?": 'howAreYou',
    'İşlər necədi': 'howAreYou',
    'çox sağ ol': 'thanks',
    'Ačiū!': 'thanks',
    'Sən kimsən?': 'help',
    'hi, what can you do?': 'help',
    'görüşərik hələlik': null,
    'Hələlik': 'bye',
  };
  for (const [text, kind] of Object.entries(cases)) assert.equal(smallTalkIn(text), kind, text);
});

it('leaves every message with a question in it to the materials', () => {
  for (const text of ['Salam, marketinq nədir?', 'hi what is a loop', 'Help me with elasticity', 'high', 'ok', '???', '', 'Thanks to whom did the theory spread?']) {
    assert.equal(smallTalkIn(text), null, text);
  }
});
