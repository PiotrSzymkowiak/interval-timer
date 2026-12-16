import { createApp } from './app.ts';

const PORT = process.env.PORT || 3000;
const app = createApp();

app.listen(PORT, () => {
  console.log(`Interval Timer app listening on port ${PORT}`);
  console.log(`Open http://localhost:${PORT} in your browser`);
});
