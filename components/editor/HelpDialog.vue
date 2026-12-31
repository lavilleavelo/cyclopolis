<template>
  <EditorModal :open="open" title="Comment utiliser l’éditeur" wide @close="emit('close')">
    <div class="space-y-5 text-sm leading-relaxed text-gray-800">
      <section>
        <h3 class="font-semibold text-gray-900">Choisir une voie</h3>
        <p>
          Choisissez la voie en haut de la page. Ses tronçons s’affichent dans la colonne de gauche et en couleur sur la
          carte. Un trait plein est un tronçon terminé, un trait en pointillés est un tronçon à venir. Les autres voies
          restent visibles en transparence et un clic dessus les ouvre.
        </p>
      </section>

      <section>
        <h3 class="font-semibold text-gray-900">Corriger un tronçon</h3>
        <p>
          Sélectionnez un tronçon, puis cliquez sur « Modifier » au-dessus de la carte. Faites glisser un point pour le
          déplacer. Cliquez sur un ⊕ entre deux points ou faites-le glisser pour ajouter un point. Si les ⊕ ne sont pas
          visibles, cliquez sur « Zoomer pour modifier ». Pour supprimer un point, cliquez dessus puis sur « Supprimer
          le point ».
        </p>
        <p class="mt-2">
          Les ronds blancs marquent le début et la fin des tronçons. Un point lâché sur un rond blanc s’y accroche. Deux
          tronçons accrochés au même point bougent ensemble quand on déplace ce point. Maintenez la touche Alt pour
          déplacer un seul point sans rien accrocher.
        </p>
      </section>

      <section>
        <h3 class="font-semibold text-gray-900">Couper un tronçon</h3>
        <p>
          Sélectionnez le tronçon, cliquez sur « Couper », puis cliquez à l’endroit voulu sur le tracé. En mode «
          Modifier », vous pouvez aussi cliquer sur un point intérieur puis sur « Couper ici ». Vérifiez les deux
          couleurs sur la carte et nommez chaque partie dans le panneau de gauche. Pour un tracé commun, vérifiez les
          voies cochées avant de confirmer avec « Couper ». Vous pouvez annuler toute la découpe avec Ctrl+Z.
        </p>
      </section>

      <section>
        <h3 class="font-semibold text-gray-900">Dessiner un tronçon en suivant les rues</h3>
        <p>
          Cliquez sur « Dessiner un nouveau tronçon », puis cliquez sur la carte de point en point. Entre deux clics,
          l’éditeur cherche le chemin dans OpenStreetMap. Par exemple, un clic au début du cours Gambetta et un clic à
          l’autre bout suffisent pour tracer tout le cours. Ajoutez un clic au milieu si le tracé prend une autre rue
          que celle voulue.
        </p>
        <p class="mt-2">
          Le choix « Aménagements » passe de préférence par les pistes et bandes cyclables existantes. Le choix « Rues »
          prend le chemin le plus court. Le choix « Ligne droite » sert pour un pont ou une rue qui n’existe pas encore.
        </p>
        <p class="mt-2">
          Pour un tronçon déjà dessiné à la main, « Caler sur les rues » le replace sur les rues d’OpenStreetMap. «
          Retracer une partie » recalcule le chemin entre deux points que vous choisissez.
        </p>
      </section>

      <section>
        <h3 class="font-semibold text-gray-900">Les aménagements d’OpenStreetMap</h3>
        <p>
          Quand on zoome, la carte montre en couleur les pistes, bandes et voies vertes déjà présentes dans
          OpenStreetMap. La légende en bas à gauche donne le sens de chaque couleur. Un point posé près d’un de ces
          traits se cale dessus. Pour une Voie Lyonnaise, une bande de couleur claire montre aussi son tracé tel qu’il
          est saisi dans OpenStreetMap.
        </p>
        <p class="mt-2">
          Le fond « Vélo » montre les mêmes aménagements sous forme d’image. Le fond « Satellite » aide pour un
          aménagement récent qui n’est pas encore dans OpenStreetMap.
        </p>
      </section>

      <section>
        <h3 class="font-semibold text-gray-900">Se reconnecter à GitHub</h3>
        <p>
          Vous pouvez travailler sans connexion à GitHub. Pour remplacer un jeton, cliquez sur votre nom ou sur « Se
          reconnecter » en haut de la page. Suivez les étapes pour créer un nouveau jeton. Si la connexion expire
          pendant l’envoi, reconnectez-vous et relancez la publication.
        </p>
      </section>

      <section>
        <h3 class="font-semibold text-gray-900">Proposer vos modifications</h3>
        <p>
          Chaque modification est enregistrée dans ce navigateur moins d’une seconde après. Vous pouvez fermer la page
          et reprendre plus tard sur le même ordinateur. En haut de la page, la mention « Enregistré dans ce navigateur
          » donne l’heure de la dernière sauvegarde. Personne d’autre ne voit ces modifications tant que vous ne les
          proposez pas.
        </p>
        <p class="mt-2">
          Le bouton « Relire et proposer » ouvre une fenêtre de relecture. Elle liste les tronçons changés et montre les
          lignes modifiées dans chaque fichier. Rien ne part tant que vous n’avez pas validé dans cette fenêtre. Une
          pull request est alors créée sur GitHub. Une personne de l’équipe la relit, puis l’ajoute à la carte 2030.
          L’éditeur travaille uniquement sur la carte 2030, qui est une version de travail du site.
        </p>
      </section>

      <section>
        <h3 class="font-semibold text-gray-900">Raccourcis clavier</h3>
        <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          <dt><kbd :class="kbd">Ctrl</kbd> + <kbd :class="kbd">Z</kbd></dt>
          <dd>Annuler la dernière action</dd>
          <dt><kbd :class="kbd">Ctrl</kbd> + <kbd :class="kbd">Maj</kbd> + <kbd :class="kbd">Z</kbd></dt>
          <dd>Rétablir</dd>
          <dt><kbd :class="kbd">Suppr</kbd></dt>
          <dd>Supprimer le point sélectionné, ou le dernier point pendant un tracé</dd>
          <dt><kbd :class="kbd">Entrée</kbd></dt>
          <dd>Terminer le tracé en cours</dd>
          <dt><kbd :class="kbd">Échap</kbd></dt>
          <dd>Quitter l’outil en cours ou fermer le tronçon</dd>
        </dl>
      </section>
    </div>
  </EditorModal>
</template>

<script setup lang="ts">
defineProps<{ open: boolean }>();
const emit = defineEmits<{ close: [] }>();

const kbd = 'rounded border border-gray-300 bg-gray-50 px-1.5 py-0.5 font-mono text-xs';
</script>
