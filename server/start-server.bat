@ECHO OFF
REM Set JAVA_HOME if Java 17+ is not on your PATH
REM SET "JAVA_HOME=C:\Path\To\Your\JDK"
REM SET "PATH=%JAVA_HOME%\bin;%PATH%"
echo Starting Minecraft Server (consciousness-world)...
java -Xms1024M -Xmx2048M -jar server.jar nogui
pause
