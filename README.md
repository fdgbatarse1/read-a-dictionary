# Read a dictionary

> "Learn more words. Read a dictionary." — poteto a xQc

Mide la entropía de un prompt para ElevenLabs Sound Effects antes de gastar créditos. Marca lo que el modelo va a tener que adivinar, propone un prompt corregido, te enseña las palabras nuevas y genera el antes y el después para compararlos.

## Correr

```bash
npm install
cp .env.example .env.local   # pon OPENAI_API_KEY y ELEVENLABS_API_KEY
npm run dev
```

Abre http://localhost:3000.

## Cómo funciona

1. `/api/analyze` manda el prompt a OpenAI con un JSON Schema estricto. El modelo solo detecta: qué partes de la escena ya están escritas, palabras vagas, varios sonidos en uno y conteos exactos. También escribe el prompt corregido.
2. La entropía no la decide el LLM. `lib/domain.ts` la calcula con una función pura: cada problema encontrado suma lo mismo, sobre el total posible para ese tipo de sonido.
3. `/api/sfx` genera el antes y el después con `eleven_text_to_sound_v3`, con la misma duración y loop para que la comparación sea justa.
4. `/api/transcribe` usa Scribe de ElevenLabs para dictar el prompt.

## De dónde salen las reglas

| Regla | Fuente |
| --- | --- |
| Describir acción, lugar, atmósfera e interpretación | [Guía de Sound Effects de ElevenLabs](https://elevenlabs.io/docs/overview/capabilities/sound-effects) |
| La palabra exacta cambia el resultado | Misma guía |
| Los conteos exactos no siempre se respetan | Misma guía |
| Un sonido por prompt | [Help center de ElevenLabs](https://elevenlabs.io/docs/help-center/product/core-capabilities/sound-effects/how-do-i-prompt-for-sound-effects) |
| Pedir material solo a sólidos que vibran | [Gaver (1993)](https://doi.org/10.1207/s15326969eco0501_1) |

## Tests

```bash
npm test
```
