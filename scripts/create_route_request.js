const http = require('http');
const data = JSON.stringify({
  truckId: 'test-eta-1',
  origin: { type: 'Point', coordinates: [77.5946, 12.9716] },
  destinationWarehouseId: '6a01eadb32f2c4c232231e76',
  cargoType: 'general',
  cargoWeightKg: 500,
  metadata: { routeSummary: { estimatedTravelTimeMin: 12.5 } },
});
const opts = {
  hostname: 'localhost',
  port: 4002,
  path: '/api/route-requests',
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
