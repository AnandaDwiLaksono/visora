import { localOutfit } from '../src/outfit.ts';

export const hair = (id: string, title: string) => ({ id, title, reason: 'Menyesuaikan rutinitas dan arah jatuh rambut.', barber: 'Pertahankan panjang atas, rapikan pelipis.', maintenance: 'low', styling: 'Sisir searah tumbuh saat rambut lembap.' });
export const testAdvice = (contour = 'round', first = hair('side-part', '60:40 Side Part + Low Taper')) => ({
  photo: { contour, visibleHair: 'Rambut tampak pada foto.' }, interpretation: 'Potongan dapat dicoba tanpa menyimpulkan bentuk wajah pasti.',
  hair: [first, hair('crop', 'Textured Crop'), hair('sweep', 'Soft Sweep')],
  glasses: { title: 'Bingkai persegi tipis', details: 'Bingkai persegi charcoal dengan lensa bening.' },
  outfit: localOutfit({ outfitStyle: 'smart-casual' }),
});
