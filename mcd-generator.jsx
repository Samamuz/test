import { useState, useRef, useCallback } from "react";
import * as mammoth from "mammoth";

// ============================================================
// XML Builder — JS port of xml_builder.py
// ============================================================

function xmlEscape(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

class WinDesignXMLBuilder {
  constructor(exerciseName, entityType = "Entit\u00e9", noteType = "Note") {
    this.exerciseName = exerciseName;
    this.entityType = entityType;
    this.noteType = noteType;
    this.buf = [];
  }

  build(model) {
    this.buf = [];
    const { entities = [], relationships = [], inheritances = [], constraints = [] } = model;

    this._writeHeader();
    this._writeFichierOpen();

    if (entities.length) {
      this._section("ENTITES");
      entities.forEach((e) => this._buildEntity(e, 2));
    }
    if (relationships.length) {
      this._section("ASSOCIATIONS");
      relationships.forEach((r) => this._buildRelationship(r, 2));
    }
    if (inheritances.length) {
      this._section("HERITAGES");
      inheritances.forEach((inh) => this._buildInheritance(inh, 2));
    }
    if (constraints.length) {
      this._section("CONTRAINTES");
      constraints.forEach((c, i) => this._buildConstraint(c, i + 1, 2));
    }

    this._writeFichierClose();
    this._writeFooter();
    return this.buf.join("\n");
  }

  _w(text, indent = 0) { this.buf.push("  ".repeat(indent) + text); }
  _blank() { this.buf.push(""); }
  _comment(text, indent = 0) {
    this._w(`<!-- ${text.replace(/--/g, " - ")} -->`, indent);
  }
  _section(title) {
    const sep = "=".repeat(60);
    this._comment(sep, 2);
    this._comment(`  ${title}`, 2);
    this._comment(sep, 2);
    this._blank();
  }
  _caract(name, value, indent = 0) {
    this._w(`<p:caract name="${xmlEscape(name)}">${xmlEscape(value)}</p:caract>`, indent);
  }

  _writeHeader() {
    this._w('<?xml version="1.0" encoding="ISO-8859-1"?>');
    this._w('<WdCommand xmlns:e="http://www.win-design.com/xml/element"');
    this._w('           xmlns:a="http://www.win-design.com/xml/action"');
    this._w('           xmlns:p="http://www.win-design.com/xml/propriete">');
    this._blank();
  }
  _writeFichierOpen() {
    this._w(`  <e:fichier name="${xmlEscape(this.exerciseName)}">`);
    this._blank();
  }
  _writeFichierClose() { this._blank(); this._w("  </e:fichier>"); }
  _writeFooter() { this._blank(); this._w("</WdCommand>"); }

  _attrLine(a) {
    let t = a.data_type || "VARCHAR";
    const dt = t.toUpperCase();
    if (["VARCHAR", "CHAR", "NVARCHAR"].includes(dt) && a.length) t = `${a.data_type}(${a.length})`;
    else if (["DECIMAL", "NUMERIC"].includes(dt) && a.precision != null) {
      t = a.scale != null ? `${a.data_type}(${a.precision},${a.scale})` : `${a.data_type}(${a.precision})`;
    }
    let parts = [`${a.name} : ${t}`];
    if (a.is_primary_key) parts.push("[PK]");
    if (a.nullable === false) parts.push("NOT NULL");
    return parts.join(" ");
  }

  _buildEntity(entity, lvl) {
    const parentInfo = entity.parent ? ` (h\u00e9rite de ${entity.parent})` : "";
    this._comment(`Entit\u00e9 : ${entity.name}${parentInfo}`, lvl);
    this._w(`<e:Objet name="${xmlEscape(entity.name)}" type="${xmlEscape(this.entityType)}">`, lvl);

    this._caract("libelle", entity.description || entity.name, lvl + 1);
    this._caract("alias", entity.name.toUpperCase(), lvl + 1);
    if (entity.parent) this._caract("entite_parente", entity.parent, lvl + 1);
    if (entity.primary_key) this._caract("identifiant", entity.primary_key, lvl + 1);

    (entity.attributes || []).forEach((a) => this._caract("attribut", this._attrLine(a), lvl + 1));

    (entity.alternate_keys || []).forEach((ak, i) => {
      this._caract(`cle_alternative_${i + 1}`, ak.join(", "), lvl + 1);
    });

    this._w("</e:Objet>", lvl);
    this._blank();
  }

  _buildRelationship(rel, lvl) {
    if (!rel.ends || rel.ends.length < 2) return;
    if (rel.ends.length === 2) this._buildBinaryRel(rel, lvl);
    else this._buildNaryRel(rel, lvl);
  }

  _cardStr(e) { return `${e.cardinality_min},${e.cardinality_max}`; }

  _buildBinaryRel(rel, lvl) {
    const e1 = rel.ends[0], e2 = rel.ends[1];
    this._comment(`Association : ${e1.entity_name}(${this._cardStr(e1)}) -- ${rel.name} -- ${e2.entity_name}(${this._cardStr(e2)})`, lvl);

    // Direction E1 -> E2
    this._w(`<e:Objet name="${xmlEscape(e1.entity_name)}" type="${xmlEscape(this.entityType)}">`, lvl);
    const role1 = e1.role || rel.name;
    this._w(`<e:ObjetLie name="${xmlEscape(e2.entity_name)}" type="${xmlEscape(this.entityType)}" role="${xmlEscape(role1)}">`, lvl + 1);
    this._w("<e:Lien>", lvl + 2);
    this._caract("libelle", rel.name, lvl + 3);
    this._caract("cardinalit\u00e9", this._cardStr(e1), lvl + 3);
    this._caract("cardinalite_cible", this._cardStr(e2), lvl + 3);
    (rel.attributes || []).forEach((a) => this._caract("attribut", this._attrLine(a), lvl + 3));
    this._w("</e:Lien>", lvl + 2);
    this._w("</e:ObjetLie>", lvl + 1);
    this._w("</e:Objet>", lvl);
    this._blank();

    // Direction E2 -> E1
    this._w(`<e:Objet name="${xmlEscape(e2.entity_name)}" type="${xmlEscape(this.entityType)}">`, lvl);
    const role2 = e2.role || rel.name;
    this._w(`<e:ObjetLie name="${xmlEscape(e1.entity_name)}" type="${xmlEscape(this.entityType)}" role="${xmlEscape(role2)}">`, lvl + 1);
    this._w("<e:Lien>", lvl + 2);
    this._caract("cardinalit\u00e9", this._cardStr(e2), lvl + 3);
    this._w("</e:Lien>", lvl + 2);
    this._w("</e:ObjetLie>", lvl + 1);
    this._w("</e:Objet>", lvl);
    this._blank();
  }

  _buildNaryRel(rel, lvl) {
    const parts = rel.ends.map((e) => `${e.entity_name}(${this._cardStr(e)})`).join(", ");
    this._comment(`Association n-aire : ${rel.name} | ${parts}`, lvl);
    this._comment("  -> Repr\u00e9sent\u00e9e comme entit\u00e9-association centrale + liens binaires", lvl);

    this._w(`<e:Objet name="${xmlEscape(rel.name)}" type="${xmlEscape(this.entityType)}">`, lvl);
    this._caract("libelle", rel.description || rel.name, lvl + 1);
    this._caract("nature", "entite_association", lvl + 1);
    (rel.attributes || []).forEach((a) => this._caract("attribut", this._attrLine(a), lvl + 1));
    this._w("</e:Objet>", lvl);
    this._blank();

    rel.ends.forEach((end) => {
      const roleLabel = end.role || `${rel.name}_${end.entity_name}`;
      this._comment(`Lien n-aire : ${rel.name}(${this._cardStr(end)}) -- ${end.entity_name}`, lvl);
      this._w(`<e:Objet name="${xmlEscape(rel.name)}" type="${xmlEscape(this.entityType)}">`, lvl);
      this._w(`<e:ObjetLie name="${xmlEscape(end.entity_name)}" type="${xmlEscape(this.entityType)}" role="${xmlEscape(roleLabel)}">`, lvl + 1);
      this._w("<e:Lien>", lvl + 2);
      this._caract("cardinalit\u00e9", this._cardStr(end), lvl + 3);
      if (end.role) this._caract("role", end.role, lvl + 3);
      this._w("</e:Lien>", lvl + 2);
      this._w("</e:ObjetLie>", lvl + 1);
      this._w("</e:Objet>", lvl);
      this._blank();
    });
  }

  _buildInheritance(inh, lvl) {
    const typeParts = [inh.total ? "totale" : "partielle", inh.disjoint ? "disjointe" : "non-disjointe"];
    const inhType = typeParts.join(", ");
    this._comment(`H\u00e9ritage ${inhType} : ${inh.parent} -> ${inh.children.join(", ")}`, lvl);

    this._w(`<e:Objet name="${xmlEscape(inh.parent)}" type="${xmlEscape(this.entityType)}">`, lvl);
    inh.children.forEach((child) => {
      this._w(`<e:ObjetLie name="${xmlEscape(child)}" type="${xmlEscape(this.entityType)}" role="Generalisation">`, lvl + 1);
      this._w("<e:Lien>", lvl + 2);
      this._caract("libelle", `H\u00e9ritage ${inhType}`, lvl + 3);
      this._caract("total", inh.total ? "oui" : "non", lvl + 3);
      this._caract("disjointe", inh.disjoint ? "oui" : "non", lvl + 3);
      this._caract("type_heritage", inhType, lvl + 3);
      this._w("</e:Lien>", lvl + 2);
      this._w("</e:ObjetLie>", lvl + 1);
    });
    this._w("</e:Objet>", lvl);
    this._blank();
  }

  _buildConstraint(cst, idx, lvl) {
    const cstName = `Contrainte_${idx}_${cst.constraint_type}`;
    this._comment(`Contrainte ${idx} (${cst.constraint_type})`, lvl);
    this._w(`<e:Objet name="${xmlEscape(cstName)}" type="${xmlEscape(this.noteType)}">`, lvl);
    this._caract("libelle", cst.constraint_type.toUpperCase().replace(/_/g, " "), lvl + 1);
    this._caract("texte", cst.description, lvl + 1);
    if (cst.entity) this._caract("entite_cible", cst.entity, lvl + 1);
    this._w("</e:Objet>", lvl);
    this._blank();
  }
}

function generateXML(exerciseName, model) {
  const builder = new WinDesignXMLBuilder(exerciseName);
  return builder.build(model);
}

// ============================================================
// Claude API — System Prompt for MCD extraction
// ============================================================

const SYSTEM_PROMPT = `Tu es un expert en modélisation conceptuelle des données (MCD) selon la méthode Merise, spécialisé dans WinDesign.

On te donne un énoncé d'exercice MCD. Tu dois extraire et retourner un JSON structuré contenant le modèle complet.

RÈGLES CRITIQUES :
1. Chaque entité DOIT avoir un identifiant (clé primaire) avec un nom explicite (id_xxx) de type INT, sauf si l'énoncé spécifie autre chose.
2. Les types de données doivent être pertinents : VARCHAR(n) pour les textes, INT pour les entiers, DECIMAL(p,s) pour les montants, DATE pour les dates, TEXT pour les longs textes, BOOLEAN pour oui/non.
3. Les cardinalités Merise sont : 0,1 / 1,1 / 0,N / 1,N
4. Identifie les héritages (spécialisation/généralisation) quand l'énoncé parle de "types", "catégories", "se décline en".
5. Identifie les contraintes : domaine (valeurs), inter-relations (comparaisons entre attributs), exclusion, métier (règles business).
6. Les associations peuvent porter des attributs.
7. Les entités enfants (héritage) n'ont PAS besoin de clé primaire propre, mais doivent avoir au moins un attribut spécifique.
8. Pour les clés alternatives, inclure-les dans l'entité concernée.

IMPORTANT : Si l'énoncé contient PLUSIEURS exercices séparés, retourne un tableau JSON avec un objet par exercice.

Format JSON attendu pour CHAQUE exercice :
{
  "exercise_name": "Nom de l'exercice",
  "entities": [
    {
      "name": "NomEntite",
      "description": "Description courte",
      "primary_key": "id_xxx",
      "parent": null,
      "alternate_keys": [["attr1", "attr2"]],
      "attributes": [
        { "name": "id_xxx", "data_type": "INT", "is_primary_key": true, "nullable": false },
        { "name": "nom", "data_type": "VARCHAR", "length": 50, "nullable": true, "is_primary_key": false }
      ]
    }
  ],
  "relationships": [
    {
      "name": "NomAssociation",
      "description": "",
      "ends": [
        { "entity_name": "Entite1", "cardinality_min": 1, "cardinality_max": "1", "role": "" },
        { "entity_name": "Entite2", "cardinality_min": 0, "cardinality_max": "N", "role": "" }
      ],
      "attributes": []
    }
  ],
  "inheritances": [
    { "parent": "EntiteParente", "children": ["Enfant1", "Enfant2"], "total": true, "disjoint": true }
  ],
  "constraints": [
    { "constraint_type": "domaine|inter_relations|exclusion|metier", "description": "Texte de la contrainte", "entity": "EntiteConcernee" }
  ]
}

Réponds UNIQUEMENT avec le JSON (ou le tableau JSON), sans markdown, sans backticks, sans explication.`;

// ============================================================
// React App Component
// ============================================================

const STEPS = {
  IDLE: "idle",
  READING: "reading",
  ANALYZING: "analyzing",
  BUILDING: "building",
  DONE: "done",
  ERROR: "error",
};

export default function MCDGenerator() {
  const [step, setStep] = useState(STEPS.IDLE);
  const [fileName, setFileName] = useState("");
  const [exerciseText, setExerciseText] = useState("");
  const [statusMsg, setStatusMsg] = useState("");
  const [results, setResults] = useState([]); // [{name, xml, model}]
  const [error, setError] = useState("");
  const [rawJson, setRawJson] = useState(null);
  const [showJson, setShowJson] = useState(false);
  const [showXml, setShowXml] = useState(null); // index
  const [apiKey, setApiKey] = useState("");
  const [showApiKey, setShowApiKey] = useState(false);
  const fileRef = useRef(null);
  const [dragOver, setDragOver] = useState(false);

  const reset = () => {
    setStep(STEPS.IDLE);
    setFileName("");
    setExerciseText("");
    setStatusMsg("");
    setResults([]);
    setError("");
    setRawJson(null);
    setShowJson(false);
    setShowXml(null);
  };

  const readDocx = useCallback(async (file) => {
    setStep(STEPS.READING);
    setFileName(file.name);
    setStatusMsg("Extraction du texte du document...");

    try {
      const arrayBuffer = await file.arrayBuffer();
      const result = await mammoth.extractRawText({ arrayBuffer });
      const text = result.value.trim();
      if (!text) throw new Error("Le document semble vide ou illisible.");
      setExerciseText(text);
      return text;
    } catch (err) {
      throw new Error(`Erreur de lecture du .docx : ${err.message}`);
    }
  }, []);

  const analyzeWithClaude = useCallback(async (text) => {
    setStep(STEPS.ANALYZING);
    setStatusMsg("Analyse de l'\u00e9nonc\u00e9 par Claude...");

    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" },
      body: JSON.stringify({
        model: "claude-sonnet-4-20250514",
        max_tokens: 8000,
        system: SYSTEM_PROMPT,
        messages: [
          { role: "user", content: `Voici l'énoncé de l'exercice MCD. Analyse-le et retourne le JSON structuré.\n\n${text}` },
        ],
      }),
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(`Erreur API Claude (${response.status}) : ${errData?.error?.message || "Erreur inconnue"}`);
    }

    const data = await response.json();
    const rawText = data.content
      .filter((b) => b.type === "text")
      .map((b) => b.text)
      .join("");

    // Parse JSON — handle possible markdown fences
    let clean = rawText.trim();
    if (clean.startsWith("```")) {
      clean = clean.replace(/^```(?:json)?\n?/, "").replace(/\n?```$/, "");
    }

    const parsed = JSON.parse(clean);
    return Array.isArray(parsed) ? parsed : [parsed];
  }, [apiKey]);

  const buildXMLFiles = useCallback((models) => {
    setStep(STEPS.BUILDING);
    setStatusMsg("G\u00e9n\u00e9ration des fichiers XML WinDesign...");

    return models.map((model) => {
      const xml = generateXML(model.exercise_name, model);
      return { name: model.exercise_name, xml, model };
    });
  }, []);

  const handleFile = useCallback(
    async (file) => {
      if (!file) return;
      if (!apiKey.trim()) {
        setError("Veuillez entrer votre cl\u00e9 API Anthropic d'abord.");
        return;
      }
      setError("");
      setResults([]);
      setRawJson(null);
      setShowJson(false);
      setShowXml(null);

      try {
        const text = await readDocx(file);
        const models = await analyzeWithClaude(text);
        setRawJson(models);
        const xmlResults = buildXMLFiles(models);
        setResults(xmlResults);
        setStep(STEPS.DONE);
        setStatusMsg(`${xmlResults.length} fichier(s) XML g\u00e9n\u00e9r\u00e9(s) avec succ\u00e8s !`);
      } catch (err) {
        setStep(STEPS.ERROR);
        setError(err.message);
        setStatusMsg("");
      }
    },
    [apiKey, readDocx, analyzeWithClaude, buildXMLFiles]
  );

  const downloadXML = (result) => {
    // Encode as ISO-8859-1 compatible (best effort in browser)
    const blob = new Blob([result.xml], { type: "application/xml;charset=iso-8859-1" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `exercice_${result.name.toLowerCase().replace(/[^a-z0-9]/g, "_")}.xml`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadAll = () => results.forEach(downloadXML);

  const handleDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file && (file.name.endsWith(".docx") || file.name.endsWith(".doc"))) handleFile(file);
    else setError("Format non support\u00e9. Veuillez utiliser un fichier .docx");
  };

  const stepProgress = { [STEPS.IDLE]: 0, [STEPS.READING]: 25, [STEPS.ANALYZING]: 55, [STEPS.BUILDING]: 85, [STEPS.DONE]: 100, [STEPS.ERROR]: 0 };

  return (
    <div style={{ minHeight: "100vh", background: "#0a0a0f", color: "#e0e0e0", fontFamily: "'JetBrains Mono', 'Fira Code', 'SF Mono', monospace", padding: 0, margin: 0 }}>
      {/* Ambient background */}
      <div style={{ position: "fixed", inset: 0, background: "radial-gradient(ellipse at 20% 50%, rgba(20, 80, 120, 0.15) 0%, transparent 50%), radial-gradient(ellipse at 80% 20%, rgba(100, 40, 120, 0.1) 0%, transparent 50%)", pointerEvents: "none", zIndex: 0 }} />

      <div style={{ position: "relative", zIndex: 1, maxWidth: 780, margin: "0 auto", padding: "40px 24px" }}>
        {/* Header */}
        <div style={{ marginBottom: 48 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 8 }}>
            <div style={{ width: 8, height: 8, borderRadius: "50%", background: "#00ff88", boxShadow: "0 0 12px #00ff88" }} />
            <span style={{ fontSize: 11, letterSpacing: 4, textTransform: "uppercase", color: "#00ff88" }}>WinDesign MCD Generator</span>
          </div>
          <h1 style={{ fontSize: 28, fontWeight: 300, margin: 0, color: "#fff", letterSpacing: -0.5 }}>
            \u00c9nonc\u00e9 <span style={{ color: "#00ff88" }}>\u2192</span> XML
          </h1>
          <p style={{ fontSize: 13, color: "#666", marginTop: 8, lineHeight: 1.6 }}>
            Importez un .docx contenant des exercices MCD Merise.{" "}
            Claude analyse l'\u00e9nonc\u00e9 et g\u00e9n\u00e8re les fichiers XML pr\u00eats pour WinDesign.
          </p>
        </div>

        {/* API Key */}
        <div style={{ marginBottom: 32, padding: "20px 24px", background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)", borderRadius: 8 }}>
          <label style={{ fontSize: 11, letterSpacing: 2, textTransform: "uppercase", color: "#888", display: "block", marginBottom: 10 }}>
            Cl\u00e9 API Anthropic
          </label>
          <div style={{ display: "flex", gap: 8 }}>
            <input
              type={showApiKey ? "text" : "password"}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="sk-ant-..."
              style={{
                flex: 1, padding: "10px 14px", background: "rgba(0,0,0,0.4)", border: "1px solid rgba(255,255,255,0.1)",
                borderRadius: 6, color: "#fff", fontSize: 13, fontFamily: "inherit", outline: "none",
              }}
            />
            <button
              onClick={() => setShowApiKey(!showApiKey)}
              style={{
                padding: "10px 14px", background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)",
                borderRadius: 6, color: "#888", fontSize: 12, cursor: "pointer", fontFamily: "inherit",
              }}
            >
              {showApiKey ? "Masquer" : "Voir"}
            </button>
          </div>
        </div>

        {/* Drop zone */}
        {step === STEPS.IDLE || step === STEPS.ERROR || step === STEPS.DONE ? (
          <div
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            onClick={() => fileRef.current?.click()}
            style={{
              padding: "48px 32px", textAlign: "center", cursor: "pointer",
              border: `2px dashed ${dragOver ? "#00ff88" : "rgba(255,255,255,0.1)"}`,
              borderRadius: 12, marginBottom: 32, transition: "all 0.3s",
              background: dragOver ? "rgba(0,255,136,0.03)" : "rgba(255,255,255,0.01)",
            }}
          >
            <input ref={fileRef} type="file" accept=".docx" style={{ display: "none" }}
              onChange={(e) => { if (e.target.files[0]) handleFile(e.target.files[0]); }} />
            <div style={{ fontSize: 36, marginBottom: 12, opacity: 0.4 }}>{dragOver ? "\u21e9" : "\u2b06"}</div>
            <div style={{ fontSize: 14, color: "#888" }}>
              {step === STEPS.DONE ? "Glissez un nouveau .docx ou cliquez pour recommencer" : "Glissez votre fichier .docx ici ou cliquez pour parcourir"}
            </div>
            {fileName && step === STEPS.DONE && (
              <div style={{ marginTop: 8, fontSize: 12, color: "#00ff88" }}>Dernier : {fileName}</div>
            )}
          </div>
        ) : null}

        {/* Progress */}
        {[STEPS.READING, STEPS.ANALYZING, STEPS.BUILDING].includes(step) && (
          <div style={{ marginBottom: 32 }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
              <span style={{ fontSize: 13, color: "#00ff88" }}>{statusMsg}</span>
              <span style={{ fontSize: 12, color: "#666" }}>{stepProgress[step]}%</span>
            </div>
            <div style={{ height: 3, background: "rgba(255,255,255,0.06)", borderRadius: 2, overflow: "hidden" }}>
              <div style={{
                height: "100%", width: `${stepProgress[step]}%`, background: "linear-gradient(90deg, #00ff88, #00cc6a)",
                borderRadius: 2, transition: "width 0.8s ease",
              }} />
            </div>
            {step === STEPS.ANALYZING && (
              <div style={{ marginTop: 16, padding: "16px 20px", background: "rgba(0,255,136,0.03)", border: "1px solid rgba(0,255,136,0.1)", borderRadius: 8 }}>
                <div style={{ fontSize: 12, color: "#00ff88", marginBottom: 6 }}>\u25cf Claude Sonnet analyse...</div>
                <div style={{ fontSize: 11, color: "#666", lineHeight: 1.5 }}>
                  Identification des entit\u00e9s, associations, h\u00e9ritages, cardinalit\u00e9s et contraintes.
                  Cela peut prendre 10-30 secondes.
                </div>
              </div>
            )}
          </div>
        )}

        {/* Error */}
        {error && (
          <div style={{
            padding: "16px 20px", marginBottom: 24, background: "rgba(255,50,50,0.06)",
            border: "1px solid rgba(255,50,50,0.2)", borderRadius: 8,
          }}>
            <div style={{ fontSize: 12, color: "#ff5050", fontWeight: 600, marginBottom: 4 }}>Erreur</div>
            <div style={{ fontSize: 13, color: "#cc4444", lineHeight: 1.5 }}>{error}</div>
            <button onClick={reset} style={{
              marginTop: 12, padding: "8px 16px", background: "rgba(255,255,255,0.05)",
              border: "1px solid rgba(255,255,255,0.1)", borderRadius: 6, color: "#888",
              fontSize: 12, cursor: "pointer", fontFamily: "inherit",
            }}>
              R\u00e9essayer
            </button>
          </div>
        )}

        {/* Results */}
        {step === STEPS.DONE && results.length > 0 && (
          <div>
            {/* Summary */}
            <div style={{
              padding: "20px 24px", marginBottom: 24, background: "rgba(0,255,136,0.03)",
              border: "1px solid rgba(0,255,136,0.12)", borderRadius: 8,
            }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <div style={{ fontSize: 14, color: "#00ff88", fontWeight: 600 }}>{statusMsg}</div>
                  <div style={{ fontSize: 12, color: "#666", marginTop: 4 }}>
                    {results.reduce((s, r) => s + (r.model.entities?.length || 0), 0)} entit\u00e9(s) \u00b7{" "}
                    {results.reduce((s, r) => s + (r.model.relationships?.length || 0), 0)} association(s) \u00b7{" "}
                    {results.reduce((s, r) => s + (r.model.inheritances?.length || 0), 0)} h\u00e9ritage(s)
                  </div>
                </div>
                {results.length > 1 && (
                  <button onClick={downloadAll} style={{
                    padding: "10px 20px", background: "#00ff88", color: "#0a0a0f", border: "none",
                    borderRadius: 6, fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "inherit",
                    letterSpacing: 1,
                  }}>
                    \u2b07 TOUT T\u00c9L\u00c9CHARGER
                  </button>
                )}
              </div>
            </div>

            {/* Per-exercise cards */}
            {results.map((r, i) => (
              <div key={i} style={{
                marginBottom: 16, background: "rgba(255,255,255,0.02)",
                border: "1px solid rgba(255,255,255,0.06)", borderRadius: 8, overflow: "hidden",
              }}>
                <div style={{ padding: "16px 20px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div>
                    <div style={{ fontSize: 15, fontWeight: 600, color: "#fff" }}>{r.name}</div>
                    <div style={{ fontSize: 11, color: "#666", marginTop: 4 }}>
                      {r.model.entities?.length || 0} entit\u00e9(s) \u00b7{" "}
                      {r.model.relationships?.length || 0} assoc. \u00b7{" "}
                      {r.model.inheritances?.length || 0} h\u00e9r. \u00b7{" "}
                      {r.model.constraints?.length || 0} contr.
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button onClick={() => setShowXml(showXml === i ? null : i)} style={{
                      padding: "8px 14px", background: "rgba(255,255,255,0.05)",
                      border: "1px solid rgba(255,255,255,0.1)", borderRadius: 6,
                      color: "#888", fontSize: 11, cursor: "pointer", fontFamily: "inherit",
                    }}>
                      {showXml === i ? "Masquer" : "Voir"} XML
                    </button>
                    <button onClick={() => downloadXML(r)} style={{
                      padding: "8px 14px", background: "#00ff88", color: "#0a0a0f",
                      border: "none", borderRadius: 6, fontSize: 11, fontWeight: 700,
                      cursor: "pointer", fontFamily: "inherit",
                    }}>
                      \u2b07 T\u00e9l\u00e9charger
                    </button>
                  </div>
                </div>

                {/* Entities/relations quick view */}
                <div style={{ padding: "0 20px 16px", display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {(r.model.entities || []).map((e, j) => (
                    <span key={j} style={{
                      padding: "3px 10px", fontSize: 10, borderRadius: 20,
                      background: e.parent ? "rgba(180,120,255,0.12)" : "rgba(0,255,136,0.08)",
                      color: e.parent ? "#b88aff" : "#00cc6a",
                      border: `1px solid ${e.parent ? "rgba(180,120,255,0.2)" : "rgba(0,255,136,0.15)"}`,
                    }}>
                      {e.name}{e.parent ? ` \u2190 ${e.parent}` : ""}
                    </span>
                  ))}
                </div>

                {/* XML preview */}
                {showXml === i && (
                  <div style={{
                    borderTop: "1px solid rgba(255,255,255,0.06)", padding: "16px 20px",
                    maxHeight: 400, overflow: "auto", background: "rgba(0,0,0,0.3)",
                  }}>
                    <pre style={{ margin: 0, fontSize: 11, lineHeight: 1.6, color: "#8a8", whiteSpace: "pre-wrap", wordBreak: "break-all" }}>
                      {r.xml}
                    </pre>
                  </div>
                )}
              </div>
            ))}

            {/* JSON debug toggle */}
            <div style={{ marginTop: 16, textAlign: "center" }}>
              <button onClick={() => setShowJson(!showJson)} style={{
                padding: "8px 16px", background: "none", border: "1px solid rgba(255,255,255,0.06)",
                borderRadius: 6, color: "#444", fontSize: 11, cursor: "pointer", fontFamily: "inherit",
              }}>
                {showJson ? "Masquer" : "Voir"} le JSON brut (debug)
              </button>
            </div>
            {showJson && rawJson && (
              <div style={{
                marginTop: 12, padding: 16, background: "rgba(0,0,0,0.3)",
                border: "1px solid rgba(255,255,255,0.06)", borderRadius: 8,
                maxHeight: 400, overflow: "auto",
              }}>
                <pre style={{ margin: 0, fontSize: 10, lineHeight: 1.5, color: "#666", whiteSpace: "pre-wrap" }}>
                  {JSON.stringify(rawJson, null, 2)}
                </pre>
              </div>
            )}

            {/* New file button */}
            <div style={{ marginTop: 32, textAlign: "center" }}>
              <button onClick={reset} style={{
                padding: "12px 28px", background: "rgba(255,255,255,0.03)",
                border: "1px solid rgba(255,255,255,0.1)", borderRadius: 8,
                color: "#888", fontSize: 13, cursor: "pointer", fontFamily: "inherit",
              }}>
                Importer un autre document
              </button>
            </div>
          </div>
        )}

        {/* Footer */}
        <div style={{ marginTop: 64, paddingTop: 24, borderTop: "1px solid rgba(255,255,255,0.04)", textAlign: "center" }}>
          <div style={{ fontSize: 10, color: "#333", letterSpacing: 2 }}>
            MCD GENERATOR \u00b7 ETML-ES \u00b7 MERISE \u2192 WINDESIGN
          </div>
        </div>
      </div>
    </div>
  );
}
