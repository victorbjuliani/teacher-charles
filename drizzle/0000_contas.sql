CREATE TABLE charles_contas (
  conta TEXT PRIMARY KEY NOT NULL,
  revisao INTEGER NOT NULL,
  dados TEXT NOT NULL,
  operacao TEXT NOT NULL,
  metodo TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE charles_operacoes (
  conta TEXT NOT NULL,
  operacao TEXT NOT NULL,
  PRIMARY KEY (conta, operacao)
);
