CREATE TABLE charles_reservas_ia (
  conta TEXT,
  operacao TEXT,
  servico TEXT NOT NULL,
  versao_aviso TEXT NOT NULL,
  reserva INTEGER NOT NULL,
  momento INTEGER NOT NULL,
  PRIMARY KEY (conta, operacao)
) WITHOUT ROWID;
