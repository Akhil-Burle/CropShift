import http from 'http';

const options = {
  hostname: 'localhost',
  port: 4002,
  path: '/api/seed',
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
  },
};

const req = http.request(options, (res) => {
  let data = '';

  res.on('data', (chunk) => {
    data += chunk;
  });

  res.on('end', () => {
    console.log('Seed Response:', data);
  });
});

req.on('error', (error) => {
  console.error('Error:', error);
});

req.write('{}');
req.end();
