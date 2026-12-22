'use strict';
// 12-22: a connection the DB drops comes out as an 'error' on it -- idle in the pool or taken out in the middle of a
// charge -- and with nobody listening that ends the whole server. Heard here once for its whole life; the query on it
// still fails to its caller as before.
module.exports = function keepAlive(pool) {
  pool.on('error', () => {}); // (an idle one: the pool says it again)
  pool.on('connect', (client) => client.on('error', (error) => console.warn('[db-pool] connection dropped', error.message)));
  return pool;
};
