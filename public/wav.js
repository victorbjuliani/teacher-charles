const taxa = 16_000;
export const maxMs = 30_000;

export async function converterWav(audio, signal) {
  const bytes = await audio.arrayBuffer();
  signal.throwIfAborted();
  // decodeAudioData entrega as amostras na frequência do contexto.
  const contexto = new OfflineAudioContext(1, 1, taxa);
  const pcm = await contexto.decodeAudioData(bytes);
  signal.throwIfAborted();
  const canais = Array.from({ length: pcm.numberOfChannels }, (_, i) => pcm.getChannelData(i));
  const quadros = Math.min(pcm.length, taxa * maxMs / 1000);
  const tamanho = quadros * 2;
  const wav = new DataView(new ArrayBuffer(44 + tamanho));
  const ascii = new TextEncoder();
  const escrever = (inicio, texto) => new Uint8Array(wav.buffer).set(ascii.encode(texto), inicio);
  escrever(0, 'RIFF');
  wav.setUint32(4, 36 + tamanho, true);
  escrever(8, 'WAVEfmt ');
  wav.setUint32(16, 16, true);
  wav.setUint16(20, 1, true);
  wav.setUint16(22, 1, true);
  wav.setUint32(24, taxa, true);
  wav.setUint32(28, taxa * 2, true);
  wav.setUint16(32, 2, true);
  wav.setUint16(34, 16, true);
  escrever(36, 'data');
  wav.setUint32(40, tamanho, true);

  let pico = 0;
  for (let i = 0; i < quadros; i++) {
    const mono = canais.reduce((soma, canal) => soma + canal[i], 0) / canais.length;
    pico = Math.max(pico, Math.abs(mono));
    const amostra = Math.max(-1, Math.min(1, mono));
    wav.setInt16(44 + i * 2, amostra * (amostra < 0 ? 32_768 : 32_767), true);
  }
  return pico >= 0.01 ? new Blob([wav.buffer], { type: 'audio/wav' }) : null;
}
