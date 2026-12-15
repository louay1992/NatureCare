// Retire the isolated review build. No credentials, inputs or outgoing requests.
Deno.serve(() => new Response(null, { status: 410 }));
