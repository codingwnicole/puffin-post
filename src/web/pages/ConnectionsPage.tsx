import { confirmAction } from '../lib/confirm'
import { useEffect,useMemo,useState,type FormEvent,type CSSProperties } from 'react'
import { api,type TrackingOptions } from '../lib/api'
import { useEntered } from '../lib/motion'
import { humanTag } from '../lib/tumblr-links'
import { formatTag, readTagFormat } from '../lib/tag-format'
import { TagFormatSelect } from '../components/TagFormatSelect'

type Assignment={id:string;characterId:string;characterName:string;blogIdentifier:string;displayLabel:string;characterTag:string|null}
type Connection={id:string;status:string;blogs:string[];assignments:Assignment[];lastSynced?:string|null;lastError?:string|null;lastErrorAt?:string|null}
const blogLabel=(value:string)=>value.replace(/\.tumblr\.com$/i,'')
// Why a Tumblr connection attempt came back here (set by /api/tumblr/connect and /callback).
const CONNECT_ERRORS:Record<string,string>={
  '400':"Tumblr didn't finish connecting. The link may have expired, or access wasn't allowed. Try connecting again.",
  '401':'Sign in to RP Thread Buddy first, then connect Tumblr again.',
  '403':'This browser is signed in to a different RP Thread Buddy account than the one that started connecting. Sign in to that account, then connect again.',
  '429':'Too many connection attempts. Wait a minute, then try again.',
}
const fmtTime=(value:string)=>new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'}).format(new Date(value))

export default function ConnectionsPage(){
  const [connections,setConnections]=useState<Connection[]>([]),[connectionsLoaded,setConnectionsLoaded]=useState(false),[options,setOptions]=useState<TrackingOptions>({characters:[],partners:[]}),[characterId,setCharacterId]=useState(''),[connectionId,setConnectionId]=useState(''),[blog,setBlog]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState(''),[assigning,setAssigning]=useState(false)
  const assignedIds=useMemo(()=>new Set(connections.flatMap(connection=>connection.assignments.map(item=>item.characterId))),[connections])
  const availableCharacters=useMemo(()=>options.characters.filter(character=>!assignedIds.has(character.id)),[options.characters,assignedIds])
  const [tag,setTag]=useState(''),[otherTags,setOtherTags]=useState<Record<string,string>>({}),[saving,setSaving]=useState(false)
  const load=()=>Promise.all([api<Connection[]>('/connections'),api<TrackingOptions>('/starters/options')]).then(([nextConnections,nextOptions])=>{
    const used=new Set(nextConnections.flatMap(connection=>connection.assignments.map(item=>item.characterId)))
    const remaining=nextOptions.characters.filter(character=>!used.has(character.id))
    setConnections(nextConnections);setConnectionsLoaded(true);setOptions(nextOptions)
    setConnectionId(current=>nextConnections.some(connection=>connection.id===current)?current:(nextConnections[0]?.id??''))
    setBlog(current=>current||nextConnections[0]?.blogs[0]||'')
    setCharacterId(current=>nextOptions.characters.some(character=>character.id===current)?current:(remaining[0]?.id??nextOptions.characters[0]?.id??''))
  })
  useEffect(()=>{
    const params=new URLSearchParams(window.location.hash.split('?')[1]??'')
    if(params.has('connected'))setNotice('Tumblr connected. Now give each character their blog.')
    const failed=params.get('tumblr_error')
    if(failed)setError(CONNECT_ERRORS[failed]??"Tumblr didn't answer. Try connecting again in a few minutes.")
    if(window.location.hash.includes('?'))window.history.replaceState(null,'','#connections') // a reload shouldn't repeat the message
    void load().catch(problem=>setError(problem.message))
  },[])
  const entered=useEntered(connectionsLoaded)
  const active=connections.find(connection=>connection.id===connectionId)
  function chooseConnection(id:string){setConnectionId(id);setBlog(connections.find(connection=>connection.id===id)?.blogs[0]??'')}
  // Other characters already on the chosen blog. A shared blog tells characters apart by tag, so the new one needs a
  // tag, and anyone who currently "writes every post here" gets one too. Nothing is removed; threads stay attached.
  const sharing=(active?.assignments??[]).filter(item=>item.blogIdentifier===blog&&item.characterId!==characterId)
  const untagged=sharing.filter(item=>!item.characterTag)
  const [tagFormat,setTagFormat]=useState(readTagFormat),suggestTag=(name:string)=>formatTag(name,tagFormat)
  const characterName=options.characters.find(character=>character.id===characterId)?.name??''
  // The chosen character may already be on this blog: start from their saved tag so one click can't overwrite it.
  const current=(active?.assignments??[]).find(item=>item.blogIdentifier===blog&&item.characterId===characterId)
  const fallbackTag=current?.characterTag?humanTag(current.characterTag):characterName?suggestTag(characterName):''
  async function assign(event:FormEvent<HTMLFormElement>){event.preventDefault();setError('');setNotice('');setSaving(true)
    try{
      for(const item of untagged)await api(`/connections/${connectionId}/blogs`,'POST',{characterId:item.characterId,blogIdentifier:blog,displayLabel:blog,characterTag:humanTag(otherTags[item.id]??suggestTag(item.characterName))})
      await api(`/connections/${connectionId}/blogs`,'POST',{characterId,blogIdentifier:blog,displayLabel:blog,characterTag:sharing.length||tag.trim()||current?.characterTag?humanTag(tag||fallbackTag):''})
      setAssigning(false);setTag('');setOtherTags({});setNotice(`${characterName} now writes on ${blogLabel(blog)}. Existing threads and history are unchanged.`);await load()
    }catch(problem){setError((problem as Error).message)}finally{setSaving(false)}}
  const assignForm=<form onSubmit={assign} className="assignment-form"><label>Character<select value={characterId} onChange={event=>setCharacterId(event.target.value)}>{options.characters.map(character=><option key={character.id} value={character.id}>{character.name}{assignedIds.has(character.id)?' (has a blog)':''}</option>)}</select></label><label>Account<select value={connectionId} onChange={event=>chooseConnection(event.target.value)}>{connections.map((connection,index)=><option key={connection.id} value={connection.id}>Tumblr account {index+1}</option>)}</select></label><label>Blog<select value={blog} onChange={event=>setBlog(event.target.value)}>{active?.blogs.map(value=><option key={value} value={value}>{blogLabel(value)}</option>)}</select></label>
    <p className="field-help rd-span">On a blog several characters share, each one's posts are found by the tag you already put on them.{sharing.length?` ${sharing.map(item=>item.characterName).join(', ')} already ${sharing.length===1?'writes':'write'} here.`:' Leave the tag empty if this character writes every post on the blog.'}</p>
    <TagFormatSelect value={tagFormat} onChange={setTagFormat}/>
    <label>{characterName||'Character'}’s tag<input value={tag} onChange={event=>setTag(event.target.value)} maxLength={200} required={sharing.length>0} placeholder={fallbackTag||'tag'}/><span className="field-help">{current?`${characterName} is already on this blog. `:''}Saved as #{humanTag(tag||fallbackTag||'tag')}</span></label>
    {untagged.map(item=><label key={item.id}>{item.characterName}’s tag<input value={otherTags[item.id]??suggestTag(item.characterName)} onChange={event=>setOtherTags(current=>({...current,[item.id]:event.target.value}))} maxLength={200} required/><span className="field-help">{item.characterName} keeps their threads; from now on only posts tagged #{humanTag(otherTags[item.id]??suggestTag(item.characterName))} count as theirs.</span></label>)}
    <button className="button" disabled={!characterId||!blog||saving}>{saving?'Saving…':'Assign blog'}</button></form>
  const hasAccounts=connections.length>0, everyoneAssigned=options.characters.length>0&&availableCharacters.length===0
  return <section aria-labelledby="page-title"><div className="connections-heading"><div><h1 id="page-title" className="page-heading">Connected accounts</h1><p className="page-description">One Tumblr login covers your main blog and every sideblog on it. Thread Buddy asks Tumblr for read access to those blogs' posts so it can see whose turn it is. It never posts, likes or follows for you.</p></div><a className="button" href="/api/tumblr/connect">Connect a Tumblr account</a></div>{error&&<p role="alert">{error}</p>}{notice&&<p role="status" className="success-pulse">{notice}</p>}
    {hasAccounts&&options.characters.length>0&&(everyoneAssigned?<section className="tracking-card assignment-complete"><div><h3>Every character has a blog.</h3><p>Add another blog or a shared-blog tag any time. Existing assignments and threads stay as they are.</p></div><button type="button" className="secondary-button" aria-expanded={assigning} onClick={()=>setAssigning(!assigning)}>{assigning?'Close':'Add another blog or tag'}</button>{assigning&&assignForm}</section>:<section className="tracking-card connection-assignment"><div className="assignment-copy"><h3>Give a character their blog.</h3><p>Pick a character and the blog they post from. You can add more blogs later without undoing this one.</p></div>{assignForm}</section>)}
    {hasAccounts&&connectionsLoaded&&options.characters.length===0&&<section className="tracking-card connection-assignment"><div className="assignment-copy"><h3>Add a character to give them a blog.</h3><p>Your blogs are connected. Each one is assigned to a character, so add your first character, then come back here.</p></div><a className="button" href="#characters?add=1">Add a character</a></section>}
    {connectionsLoaded&&!hasAccounts&&<section className="empty-state connections-empty"><h3>Connect Tumblr once, track every blog.</h3><p>RP Thread Buddy reads your main blog and every sideblog on that login, so each character can have their own writing home. You choose which blogs belong to which character next. It never posts for you.</p><a className="button" href="/api/tumblr/connect">Connect a Tumblr account</a></section>}
    <div className="connection-list" data-entered={entered?'':undefined}>{connections.map((connection,index)=><article className="tracking-card connection-card" style={{'--i':index} as CSSProperties} key={connection.id}><div><p className="eyebrow">Tumblr account {index+1}</p><h3>{connection.status==='active'?'Connected':connection.status}</h3>{connection.lastSynced&&<p className="connection-sync">Last synced {fmtTime(connection.lastSynced)}</p>}{connection.lastError&&<p className="connection-sync-error" role="alert">Last error {connection.lastErrorAt?fmtTime(connection.lastErrorAt):''}: {connection.lastError}</p>}<button type="button" className="danger-button connection-remove" onClick={async()=>{if(!await confirmAction('Remove this Tumblr account? Your threads and character assignments stay, but they stop refreshing until you connect the account again.'))return;try{setError('');await api(`/connections/${connection.id}`,'DELETE');setNotice('Tumblr account removed.');await load()}catch(problem){setError((problem as Error).message)}}}>Remove account</button></div>{connection.blogs.length?<ul className="blog-list">{connection.blogs.map(value=>{const assigned=connection.assignments.filter(item=>item.blogIdentifier===value);return <li key={value}><div className="connected-blog-heading"><code>{blogLabel(value)}</code><span>{assigned.length?`${assigned.length} ${assigned.length===1?'character':'characters'} assigned`:'Available to assign'}</span></div>{assigned.length>0&&<ul className="connection-assignment-list">{assigned.map(item=><li key={item.id}><span><strong>{item.characterName}</strong>{item.characterTag?` · posts tagged #${humanTag(item.characterTag)}`:' writes every post here'}</span><button type="button" className="secondary-button" onClick={()=>void api(`/connections/${connection.id}/blogs/${item.id}`,'DELETE').then(load).catch(problem=>setError(problem.message))}>Unassign</button></li>)}</ul>}</li>})}</ul>:<p>No blogs were returned by Tumblr. Try reconnecting the account.</p>}</article>)}</div>
  </section>
}
