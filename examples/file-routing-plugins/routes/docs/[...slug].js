export function GET(ctx) {
  ctx.json({ route: 'docs/[...slug].js', slug: ctx.params['*'] });
}
