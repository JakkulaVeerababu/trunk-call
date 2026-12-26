# Offline English voiceover for scripts/make-story.mjs. No keys or network.
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Speech
$reader = [System.Speech.Synthesis.SpeechSynthesizer]::new()
try {
  $voices = @($reader.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.Name -like 'en-*' } | ForEach-Object { $_.VoiceInfo.Name })
  if ($voices.Count -eq 0) {throw 'An offline English Windows speech voice is required.'}
  $reader.SelectVoice($(if ($voices -contains "Microsoft Heera") {"Microsoft Heera"} else {$voices[0]}))
  $reader.Rate = 1
  foreach ($line in (Get-Content -LiteralPath "data/story/words.json" -Encoding UTF8 -Raw | ConvertFrom-Json)) {
    $reader.SetOutputToWaveFile((Join-Path $PWD ("data/story/" + $line.id + ".wav")))
    $reader.Speak($line.text)
    $reader.SetOutputToNull()
  }
} finally {
  $reader.Dispose()
}
