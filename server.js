const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = socketIo(server);

app.use(express.static(__dirname));

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'host.html')));
app.get('/play', (req, res) => res.sendFile(path.join(__dirname, 'player.html')));

let players = {};
let currentQuestion = null;
let questionStartTime = 0;

io.on('connection', (socket) => {
    console.log('Cliente conectado:', socket.id);

    socket.on('request-avatars', () => {
        const takenAvatars = Object.values(players).map(p => p.avatarId);
        socket.emit('available-avatars', { takenAvatars });
    });

    socket.on('join-game', (data) => {
        if (Object.values(players).some(p => p.avatarId === data.avatarId)) {
            socket.emit('avatar-taken');
            return;
        }

        players[socket.id] = {
            id: socket.id,
            nickname: data.nickname,
            avatarId: data.avatarId,
            avatarImg: data.avatarImg,
            score: 0,
            currentAnswer: null,
            answerTime: null
        };

        io.emit('updateLobby', Object.values(players));
        socket.emit('join-success');
        console.log(`${data.nickname} se unió`);
    });

    socket.on('startGame', () => {
        console.log('Juego iniciado');
        io.emit('game-started');
    });

    socket.on('nextQuestion', (data) => {
        currentQuestion = data;
        questionStartTime = Date.now();
        Object.values(players).forEach(p => {
            p.currentAnswer = null;
            p.answerTime = null;
        });
        io.emit('question-started', { question: currentQuestion });
    });

    socket.on('submit-answer', (data) => {
        if (players[socket.id] && currentQuestion) {
            players[socket.id].currentAnswer = data.answer;
            players[socket.id].answerTime = Date.now() - questionStartTime;
            
            const answerCount = Object.values(players).filter(p => p.currentAnswer !== null).length;
            io.emit('answerReceivedCount', answerCount);
            
            socket.emit('answer-acknowledged');
        }
    });

    socket.on('revealResults', (data) => {
        const correctColor = data.correctColor;
        const stats = { red: 0, blue: 0, yellow: 0, green: 0 };
        const playerStates = {};

        // Si correctColor es "all", TODAS las respuestas son correctas
        const isAllCorrect = correctColor === 'all';

        Object.values(players).forEach(p => {
            if (p.currentAnswer !== null) {
                stats[p.currentAnswer]++;
                
                const isCorrect = isAllCorrect || (p.currentAnswer === correctColor);
                let points = 0;
                
                if (isCorrect) {
                    const timeBonus = Math.max(0, 1000 - Math.floor(p.answerTime / 30));
                    points = 500 + timeBonus;
                    p.score += points;
                }
                
                playerStates[p.id] = {
                    ...p,
                    lastAnswerCorrect: isCorrect,
                    lastPoints: points
                };
            } else {
                playerStates[p.id] = {
                    ...p,
                    lastAnswerCorrect: false,
                    lastPoints: 0
                };
            }
        });

        io.emit('showResults', { correctColor, stats, playerStates });
    });

    socket.on('disconnect', () => {
        if (players[socket.id]) {
            console.log(`${players[socket.id].nickname} se desconectó`);
            delete players[socket.id];
            io.emit('updateLobby', Object.values(players));
        }
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`✅ Servidor: http://localhost:${PORT}`);
    console.log(`📺 Host: http://localhost:${PORT}`);
    console.log(`📱 Jugador: http://localhost:${PORT}/play`);
});