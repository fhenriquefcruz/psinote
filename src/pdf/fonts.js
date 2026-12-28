import serif from '../assets/fonts/Newsreader-400Regular.ttf?url';
import serifMedium from '../assets/fonts/Newsreader-500Medium.ttf?url';
import sans from '../assets/fonts/Inter-400Regular.ttf?url';
import sansStrong from '../assets/fonts/Inter-600SemiBold.ttf?url';

const SOURCES = {
  serif,
  'serif-medium': serifMedium,
  sans,
  'sans-strong': sansStrong
};

const toBase64 = (buffer) => {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(binary);
};

let cache = null;

export const loadDocumentFonts = () => {
  cache ??= Promise.all(
    Object.entries(SOURCES).map(async ([name, url]) => {
      const response = await fetch(url);
      if (!response.ok) throw new Error('As fontes do documento não foram carregadas.');
      return [name, toBase64(await response.arrayBuffer())];
    })
  )
    .then((entries) => Object.fromEntries(entries))
    .catch((error) => {
      cache = null;
      throw error;
    });
  return cache;
};
