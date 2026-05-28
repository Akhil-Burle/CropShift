import { execFile } from 'child_process';
import dns from 'dns';
import { promisify } from 'util';
import { fileURLToPath } from 'url';

const execFileAsync = promisify(execFile);
const pythonExecutable = process.env.PYTHON_EXECUTABLE || (process.platform === 'win32' ? 'py' : 'python3');
const routingScriptPath = fileURLToPath(new URL('./routing_engine.py', import.meta.url));

function buildPythonInvocation(scriptPath, args) {
  if (pythonExecutable === 'py') {
    return {
      command: pythonExecutable,
      args: ['-3', scriptPath, ...args],
    };
  }

  return {
    command: pythonExecutable,
    args: [scriptPath, ...args],
  };
}

function toCoordinatePair(coordinates) {
  if (!coordinates || typeof coordinates !== 'object') {
    throw new Error('source and destination coordinates are required');
  }

  const latitude = Number(coordinates.latitude);
  const longitude = Number(coordinates.longitude);

  if (Number.isNaN(latitude) || Number.isNaN(longitude)) {
    throw new Error('latitude and longitude must be valid numbers');
  }

  return { latitude, longitude };
}

function applyDnsFallback() {
  const customServers = process.env.MONGO_DNS_SERVERS;

  if (customServers) {
    const servers = customServers
      .split(',')
      .map((server) => server.trim())
      .filter(Boolean);

    if (servers.length > 0) {
      dns.setServers(servers);
      return;
    }
  }

  dns.setServers(['1.1.1.1', '8.8.8.8']);
}

export async function getSafeRoutePolyline(sourceCoordinates, destinationCoordinates) {
  const source = toCoordinatePair(sourceCoordinates);
  const destination = toCoordinatePair(destinationCoordinates);

  try {
    const invocation = buildPythonInvocation(routingScriptPath, [
      String(source.latitude),
      String(source.longitude),
      String(destination.latitude),
      String(destination.longitude),
    ]);

    const { stdout } = await execFileAsync(invocation.command, invocation.args, {
      maxBuffer: 10 * 1024 * 1024,
    });

    return JSON.parse(stdout);
  } catch (error) {
    const output = error?.stdout || error?.stderr;

    if (output) {
      try {
        return JSON.parse(output);
      } catch (_parseError) {
        throw new Error(`routing_engine.py failed: ${output.toString().trim()}`);
      }
    }

    throw new Error('routing_engine.py did not return valid JSON');
  }
}
