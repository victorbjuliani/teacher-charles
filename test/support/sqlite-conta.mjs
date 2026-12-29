import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function abrirBancoLocal(diretorio) {
  const diario = JSON.parse(readFileSync(join(diretorio, 'meta', '_journal.json'), 'utf8'));
  if (diario.dialect !== 'sqlite') throw new Error('As migrações da prévia precisam usar SQLite.');
  const migracoes = diario.entries.map(({ tag }) => readFileSync(join(diretorio, tag + '.sql'), 'utf8'));
  const sqlite = new DatabaseSync(':memory:');
  for (const sql of migracoes) sqlite.exec(sql);

  function preparar(sql, parametros = []) {
    const stmt = sqlite.prepare(sql);
    return {
      bind: (...valores) => preparar(sql, valores),
      first: async () => stmt.get(...parametros) ?? null,
      executar: () => ({ success: true, results: stmt.all(...parametros) })
    };
  }

  const DB = {
    prepare: preparar,
    async batch(comandos) {
      sqlite.exec('BEGIN');
      try {
        const resultado = comandos.map(comando => comando.executar());
        sqlite.exec('COMMIT');
        return resultado;
      } catch (erro) {
        sqlite.exec('ROLLBACK');
        throw erro;
      }
    }
  };
  return { DB, sqlite };
}
