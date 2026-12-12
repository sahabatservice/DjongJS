export function GET(ctx) {
  ctx.json({ route: 'users/[id].js', userId: ctx.params.id });
}
