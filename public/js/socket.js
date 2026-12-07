
export default class Socket {
    constructor() {
        this.conexao = null
        this.eventos = new Map()
    }

    conectar() {
        if (
            this.conexao &&
            (
                this.conexao.readyState === WebSocket.OPEN ||
                this.conexao.readyState === WebSocket.CONNECTING
            )
        ) {
            return
        }

        const protocolo = location.protocol === 'https:'
            ? 'wss:'
            : 'ws:'

        this.conexao = new WebSocket(
            `${protocolo}//${location.host}/ws`
        )

        this.conexao.addEventListener('open', () => {
            console.log('Conectado ao servidor!')
        })

        this.conexao.addEventListener('message', evento => {
            let dados

            try {
                dados = JSON.parse(evento.data)
            } catch (erro) {
                console.error('Mensagem inválida recebida:', erro)
                return
            }

            console.log('Mensagem recebida:', dados)

            const callbacks = this.eventos.get(dados.type) ?? []

            callbacks.forEach(callback => {
                callback(dados.payload)
            })
        })

        this.conexao.addEventListener('close', () => {
            console.log('Conexão encerrada.')
        })

        this.conexao.addEventListener('error', erro => {
            console.error('Erro na conexão:', erro)
        })
    }

    enviar(tipo, payload = {}) {
        if (
            !this.conexao ||
            this.conexao.readyState !== WebSocket.OPEN
        ) {
            console.error('WebSocket não está conectado.')
            return
        }

        this.conexao.send(JSON.stringify({
            type: tipo,
            payload
        }))
    }

    ouvir(tipo, callback) {
        if (!this.eventos.has(tipo)) {
            this.eventos.set(tipo, [])
        }

        this.eventos.get(tipo).push(callback)
    }
}
