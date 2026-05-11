export async function* typingStream(text: string, msPerChar = 10) {
  let acc = "";
  for (const ch of text) {
    acc += ch;
    yield acc;
    await new Promise((r) => setTimeout(r, msPerChar));
  }
}

