const http = require('http');
const data = JSON.stringify({ latitude: 12.9716, longitude: 77.5946, radiusKm: 8 });
const opts = {
  hostname: 'localhost',
  port: 4002,
  path: '/api/trigger-disaster',
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(data),
  },
};

const req = http.request(opts, (res) => {
  let d = '';
  res.on('data', (c) => (d += c));
  res.on('end', () => {
    try {
      console.log('STATUS', res.statusCode);
      console.log(JSON.stringify(JSON.parse(d), null, 2));
    } catch (e) {
      console.log(d);
    }
  });
});

req.on('error', (e) => console.error('ERR', e));
req.write(data);
req.end();
