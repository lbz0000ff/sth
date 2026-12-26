@echo off
ssh -t -o StrictHostKeyChecking=yes lbzpi@lbzpi "~/.local/bin/telemono mobile"
pause
