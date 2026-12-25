!macro customInit
  nsExec::ExecToLog 'taskkill /F /IM MoodMD.exe /T'
  Sleep 400
!macroend

!macro customCheckAppRunning
  nsExec::ExecToLog 'taskkill /F /IM MoodMD.exe /T'
  Sleep 400
!macroend
