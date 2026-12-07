import { authService } from './src/domains/auth/auth.service';

async function testBootstrap() {
  try {
    const data = await authService.getSessionBootstrap('d092d281-c4a7-496f-89a8-73a4f607f51f');
    console.log(JSON.stringify(data, null, 2));
  } catch (err) {
    console.error('Error:', err);
  }
}

testBootstrap();
