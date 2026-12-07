"""Render native XML using the current app, the local plan, and instance-generated IDs."""
from pathlib import Path
import json, subprocess, tempfile, copy
import xml.etree.ElementTree as ET
ROOT=Path(__file__).resolve().parents[1]
APP='852601f30ffc5750a5226dd530d1b2bd'
SCOPE='x_2326424_legal_0'
META=ROOT/APP
MAP=ROOT/'features/record_ids.json'

def values(e):return {c.tag:c.text or '' for c in e if not list(c)}
def save(path,root):
    ET.indent(root,space='    ');path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text('<?xml version="1.0" encoding="UTF-8"?>'+ET.tostring(root,encoding='unicode')+'\n')
def set_values(node,data):
    for k,v in data.items():
        if k.startswith('_'):continue
        child=node.find(k)
        if child is None:child=ET.SubElement(node,k)
        child.text=str(v) if v is not None else ''

def build():
    records={};locations={};originals={}
    for path in sorted(META.rglob('*.xml')):
        root=ET.parse(path).getroot()
        if root.tag!='record_update':continue
        for node in root:
            if node.tag=='sys_translated_text':continue
            if node.tag=='sys_ui_section':
                data={'sys_id':node.get('section_id'),'name':node.get('table'),'caption':node.get('caption'),'view':node.get('view',''),'sys_scope':APP,'sys_package':APP}
                records.setdefault('sys_ui_section',[]).append(data);locations[('sys_ui_section',data['sys_id'])]=path
                for e in node.findall('sys_ui_element'):records.setdefault('sys_ui_element',[]).append(values(e))
                continue
            if node.tag=='sys_ui_form_sections':
                for e in node:records.setdefault(e.tag,[]).append(values(e))
                continue
            if node.tag in ['sys_ui_related_list','sys_ui_related'] and node.get('table'):
                for e in node:records.setdefault(e.tag,[]).append(values(e))
                continue
            data=values(node)
            if not data:continue
            if not data.get('sys_id'):data['sys_id']='composite:'+node.tag+':'+data.get('name','')+':'+data.get('element','')
            records.setdefault(node.tag,[]).append(data);locations[(node.tag,data['sys_id'])]=path;originals[(node.tag,data['sys_id'])]=copy.deepcopy(node)
    records['sys_scope']=[{'sys_id':APP,'scope':SCOPE}]
    payload={'records':records,'schema':json.loads((ROOT/'features/instance_schema.json').read_text()),'ids':json.loads((ROOT/'features/instance_ids.json').read_text())['ids'],'id_map':json.loads(MAP.read_text()) if MAP.exists() else {}}
    with tempfile.TemporaryDirectory() as d:
        a=Path(d)/'input.json';b=Path(d)/'output.json';a.write_text(json.dumps(payload))
        subprocess.run(['node','features/plan_metadata.js',str(a),str(b)],cwd=ROOT,check=True);plan=json.loads(b.read_text())
    id_map=plan['id_map'];used=set(id_map.values());pool=payload['ids']
    def identity(key):
        if key not in id_map:id_map[key]=next(x for x in pool if x not in used);used.add(id_map[key])
        return id_map[key]
    touched=plan['touched'];all_records=plan['records'];section_elements={}
    for row in touched.get('sys_ui_element',{}).values():section_elements.setdefault(row['sys_ui_section'],[]).append(row)
    for table,rows in touched.items():
        if table in ['sys_ui_section','sys_ui_element','sys_ui_related_list','sys_ui_related_list_entry']:continue
        for sid,data in rows.items():
            old=originals.get((table,sid));node=copy.deepcopy(old) if old is not None else ET.Element(table,{'action':'INSERT_OR_UPDATE'})
            clean={k:v for k,v in data.items() if not k.startswith('_')}
            if sid.startswith('composite:'):clean.pop('sys_id',None)
            else:clean['sys_class_name']=table
            if table=='sys_dictionary':
                name=data['name'];field=data.get('element','');key='sys_dictionary_'+name+'_'+(field or 'null')
                path=locations.get((table,sid),META/'update'/f'{key}.xml');node.set('table',name);node.set('element',field)
                clean['sys_update_name']=(old.findtext('sys_update_name') if old is not None else None) or ('sys_dictionary_'+name+'_'+(field or 'NULL'))
            elif table=='sys_choice':
                path=META/'author_elective_update'/f'sys_choice_{data["name"]}_{data["element"]}.xml'
                root=ET.parse(path).getroot() if path.exists() else ET.Element('record_update',{'table':'sys_choice'})
                existing=next((x for x in root.findall('sys_choice') if x.findtext('sys_id')==sid),None)
                if existing is not None:node=existing
                else:root.append(node)
                set_values(node,clean);save(path,root);continue
            else:path=locations.get((table,sid),META/'update'/f'{table}_{sid}.xml');clean['sys_update_name']=f'{table}_{sid}'
            set_values(node,clean);root=ET.Element('record_update',{'table':table});root.append(node);save(path,root)
    for sid,rows in section_elements.items():
        section=next(s for s in all_records['sys_ui_section'] if s['sys_id']==sid)
        path=locations.get(('sys_ui_section',sid),META/'update'/f'sys_ui_section_{sid}.xml')
        root=ET.parse(path).getroot() if path.exists() else ET.Element('record_update');node=root.find('sys_ui_section')
        if node is None:node=ET.SubElement(root,'sys_ui_section',{'caption':section.get('caption','Practice Management'),'section_id':sid,'sys_domain':'global','table':section['name'],'version':'3','view':''})
        for r in rows:
            child=next((e for e in node.findall('sys_ui_element') if e.findtext('sys_id')==r['sys_id']),None)
            if child is None:child=ET.SubElement(node,'sys_ui_element',{'action':'INSERT_OR_UPDATE'})
            set_values(child,{k:v for k,v in r.items() if k not in ['sys_scope','sys_package']})
        section_record=node.find('sys_ui_section')
        if section_record is None:
            section_record=ET.SubElement(node,'sys_ui_section',{'action':'INSERT_OR_UPDATE'})
            set_values(section_record,{'sys_id':sid,'name':section['name'],'caption':section.get('caption','Practice Management'),'sys_scope':APP,'sys_package':APP,'sys_class_name':'sys_ui_section','sys_update_name':'sys_ui_section_'+sid,'view':'Default view','sys_domain':'global','sys_domain_path':'/'})
        save(path,root)
        existing=next((r for r in all_records.get('sys_ui_form',[]) if r.get('name')==section['name']),None)
        if existing is None:
            form_id=identity('form:'+section['name']);link_id=identity('form_section:'+section['name'])
            root=ET.Element('record_update');group=ET.SubElement(root,'sys_ui_form_sections',{'form_id':form_id,'sys_domain':'global','table':section['name'],'version':'3'})
            link=ET.SubElement(group,'sys_ui_form_section',{'action':'INSERT_OR_UPDATE'});set_values(link,{'sys_id':link_id,'sys_ui_form':form_id,'sys_ui_section':sid,'position':'0'})
            form=ET.SubElement(group,'sys_ui_form',{'action':'INSERT_OR_UPDATE'});set_values(form,{'sys_id':form_id,'name':section['name'],'sys_scope':APP,'sys_package':APP,'sys_class_name':'sys_ui_form','view':'Default view','sys_update_name':'sys_ui_form_sections_'+form_id})
            save(META/'update'/f'sys_ui_form_sections_{form_id}.xml',root)
    # Related-list configurations are grouped exports, like form sections.
    for sid,config in touched.get('sys_ui_related_list',{}).items():
        root=ET.Element('record_update');group=ET.SubElement(root,'sys_ui_related',{'table':config['name'],'sys_domain':'global','view':'','version':'2'})
        for entry in all_records.get('sys_ui_related_list_entry',[]):
            if entry.get('list_id')==sid:
                node=ET.SubElement(group,'sys_ui_related_list_entry',{'action':'INSERT_OR_UPDATE'});set_values(node,entry)
        node=ET.SubElement(group,'sys_ui_related_list',{'action':'INSERT_OR_UPDATE'});set_values(node,{**config,'sys_class_name':'sys_ui_related_list','sys_scope':APP,'sys_package':APP,'sys_domain_path':'/','sys_update_name':'sys_ui_related_'+config['name']+'_null'})
        save(META/'update'/f'sys_ui_related_{config["name"]}_null.xml',root)
    dbos={r['name']:r for r in all_records['sys_db_object']};columns={}
    for r in all_records['sys_dictionary']:
        if r.get('name','').startswith(SCOPE+'_'):columns.setdefault(r['name'],[]).append(r)
    for name,rows in columns.items():
        path=META/'dictionary'/f'{name}.xml';root=ET.parse(path).getroot() if path.exists() else ET.Element('database');collection=root.find('element')
        if collection is None:collection=ET.SubElement(root,'element',{'name':name,'label':dbos[name].get('label',name),'type':'collection','db_object_id':dbos[name]['sys_id']})
        for r in rows:
            field=r.get('element','')
            if not field:continue
            e=next((x for x in collection.findall('element') if x.get('name')==field),None)
            if e is None:e=ET.SubElement(collection,'element',{'name':field})
            for source,target in [('internal_type','type'),('column_label','label'),('mandatory','mandatory'),('max_length','max_length'),('read_only','read_only'),('reference','reference'),('default_value','default'),('display','display'),('unique','unique'),('attributes','attributes')]:
                if r.get(source):e.set(target,r[source])
                elif source=='reference':e.attrib.pop(target,None)
            choices=[c for c in all_records.get('sys_choice',[]) if c.get('name')==name and c.get('element')==field and c.get('language')=='en']
            if choices:
                old=e.find('choice')
                if old is not None:e.remove(old)
                choice=ET.SubElement(e,'choice')
                for c in sorted(choices,key=lambda c:int(c.get('sequence') or 0)):ET.SubElement(choice,'element',{'label':c.get('label',c['value']),'value':c['value'],'sequence':c.get('sequence','0'),'inactive_on_update':'false'})
        save(path,root)
    MAP.write_text(json.dumps(id_map,indent=2,sort_keys=True)+'\n')
    prototype=META/'update/sys_script_fix_8a68a9cd0f81df50a5226dd530d1b214.xml'
    if prototype.exists():prototype.unlink()
    print(f'Rendered {sum(len(rows) for rows in touched.values())} native metadata records; {len(id_map)} stable instance-generated identities reserved.')

if __name__=='__main__':build()
