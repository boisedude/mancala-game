import { render, screen } from '@testing-library/react'
import App from '../App'

describe('App', () => {
  it('renders without crashing', () => {
    render(<App />)
    // App should render the router without errors
    expect(document.body).toBeInTheDocument()
  })

  it('renders Mancala game by default', () => {
    render(<App />)
    // Check that Mancala game content is rendered
    const heading = screen.getByRole('heading', {
      name: /^Mancala$/i,
    })
    expect(heading).toBeInTheDocument()
  })

  it('has New Game button', () => {
    render(<App />)
    const newGameButton = screen.getByRole('button', { name: /New Game/i })
    expect(newGameButton).toBeInTheDocument()
  })
})
