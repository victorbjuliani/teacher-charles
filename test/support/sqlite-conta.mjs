import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function abrirBancoLocal(diretorio) {
  const sqlite = new DatabaseSync(':memory:');
  for (const nome of readdirSync(diretorio).sort().filter(nome => nome.endsWith('.sql'))) {
    sqlite.exec(readFileSync(join(diretorio, nome), 'utf8'));
  }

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
