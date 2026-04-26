import  * as fs from 'fs';
import {parseLine} from "./lineParser";
import {applyEvent, initialState, type CombatState} from "./boardState";

// logpath: power.log elérési út; myName: saját BTag; onStateChange: callback az új állapotra
export function startLogParser(logpath: string, myName: string, onStateChange : (state: CombatState) => void){
    let state = initialState();
    let fileOffset = 0;

    function readNewLines(){
        // Ha a fájl még nem létezik kihagyjuk okosba
        if(!fs.existsSync(logpath)) {return;}
        const {size} = fs.statSync(logpath);
        // fajlmeret nem valtozik = nincs uj adat
        if(size <= fileOffset) {return;}

        const buffer = Buffer.alloc(size - fileOffset);
        const fd = fs.openSync(logpath, 'r');
        fs.readSync(fd, buffer, 0, buffer.length, fileOffset);
        fs.closeSync(fd);
        fileOffset = size;

        const lines = buffer.toString('utf8').split('\n');
        for(const l of lines){
            console.log('[RAW]', l)
            const event = parseLine(l, myName);
            if(event){
                console.log('[LogParser] event:', event)
                state = applyEvent(state, event);
                onStateChange(state);
            }
        }
    }
    //amikor elindul s program offsetet vegere rakjuk h meglevo sorokat ne dolgozzunk fel
    if(fs.existsSync(logpath)){
        fileOffset = fs.statSync(logpath).size;
    }
    // 500ms uj sor ellenorzes
    const interval = setInterval(readNewLines, 500);
    return () => clearInterval(interval);
}