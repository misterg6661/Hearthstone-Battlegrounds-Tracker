import './App.css';
import Overlay from './components/Overlay/Overlay'
import CardBrowser from './components/CardBrowser/CardBrowser'

function App() {
    return (
        <div className="app">
            <Overlay />
            <CardBrowser />
        </div>
    )
}
export default App;