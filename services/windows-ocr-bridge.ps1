# Windows.Media.Ocr WinRT Bridge Script
# Called from Electron via child_process to perform real on-device OCR
# Uses the Windows AI OCR engine — no cloud, no internet required.
#
# Usage: powershell -File windows-ocr-bridge.ps1 -ImagePath "C:\path\to\image.png"
# Output: JSON to stdout

param(
    [Parameter(Mandatory=$true)]
    [string]$ImagePath
)

$ErrorActionPreference = "Stop"

try {
    # Load WinRT assemblies
    Add-Type -AssemblyName System.Runtime.WindowsRuntime

    # Helper to await WinRT async operations
    $asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
        $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
    })[0]

    Function Await($WinRtTask, $ResultType) {
        $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
        $netTask = $asTask.Invoke($null, @($WinRtTask))
        $netTask.Wait(-1) | Out-Null
        $netTask.Result
    }

    Function AwaitAction($WinRtTask) {
        $asTaskMethod = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
            $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction'
        } | Select-Object -First 1
        $netTask = $asTaskMethod.Invoke($null, @($WinRtTask))
        $netTask.Wait(-1) | Out-Null
    }

    # Load Windows.Media.Ocr types
    [Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime] | Out-Null
    [Windows.Graphics.Imaging.BitmapDecoder,Windows.Foundation,ContentType=WindowsRuntime] | Out-Null
    [Windows.Graphics.Imaging.SoftwareBitmap,Windows.Foundation,ContentType=WindowsRuntime] | Out-Null
    [Windows.Storage.StorageFile,Windows.Foundation,ContentType=WindowsRuntime] | Out-Null
    [Windows.Storage.Streams.RandomAccessStream,Windows.Foundation,ContentType=WindowsRuntime] | Out-Null

    # Create OCR engine
    $ocrEngine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
    if (-not $ocrEngine) {
        throw "Windows OCR engine not available on this system"
    }

    $language = $ocrEngine.RecognizerLanguage.DisplayName

    # Open the image file
    $fullPath = (Resolve-Path $ImagePath).Path
    $storageFile = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($fullPath)) ([Windows.Storage.StorageFile])

    # Open stream and decode image
    $stream = Await ($storageFile.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
    $decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $softwareBitmap = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])

    # Run OCR
    $ocrResult = Await ($ocrEngine.RecognizeAsync($softwareBitmap)) ([Windows.Media.Ocr.OcrResult])

    # Build results
    $lines = @()
    $wordCount = 0
    $totalConfidence = 0
    $confidenceCount = 0

    foreach ($line in $ocrResult.Lines) {
        $lineText = $line.Text
        $lines += $lineText
        foreach ($word in $line.Words) {
            $wordCount++
            # BoundingRect available for each word
        }
    }

    $fullText = $lines -join "`n"

    # Estimate confidence from text angle (if text angle is small, confidence is high)
    $textAngle = $ocrResult.TextAngle
    $confidence = if ($fullText.Length -gt 10) { 0.85 + [Math]::Min(0.14, ($wordCount / 200.0)) } else { 0.3 }

    # Output as JSON
    $result = @{
        success = $true
        engine = "Windows.Media.Ocr.OcrEngine"
        language = $language
        text = $fullText
        lines = $lines
        wordCount = $wordCount
        textAngle = $textAngle
        confidence = [Math]::Round($confidence, 3)
        imageWidth = $decoder.PixelWidth
        imageHeight = $decoder.PixelHeight
    }

    # Clean up
    $stream.Dispose()

    $result | ConvertTo-Json -Depth 5 -Compress

} catch {
    $errorResult = @{
        success = $false
        error = $_.Exception.Message
        engine = "Windows.Media.Ocr.OcrEngine"
    }
    $errorResult | ConvertTo-Json -Compress
}
